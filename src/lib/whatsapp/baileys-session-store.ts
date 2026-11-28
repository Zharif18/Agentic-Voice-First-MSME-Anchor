import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  AuthenticationCreds,
  AuthenticationState,
  BufferJSON,
  initAuthCreds,
  proto,
  SignalDataSet,
  SignalDataTypeMap,
} from "@whiskeysockets/baileys";
import { getConfig } from "@/lib/config";
import { createServiceSupabaseClient } from "@/lib/db/supabase-client";

interface EncryptedEnvelope {
  v: 1;
  iv: string;
  tag: string;
  ciphertext: string;
}

interface PersistedSessionBlob {
  creds: AuthenticationCreds;
  keys: Record<string, Record<string, unknown>>;
}

function deriveKey(secret: string): Buffer {
  return crypto.createHash("sha256").update(secret, "utf8").digest();
}

export function encryptSessionPayload(plaintext: string, secret: string): string {
  const key = deriveKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const envelope: EncryptedEnvelope = {
    v: 1,
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    ciphertext: encrypted.toString("base64"),
  };
  return JSON.stringify(envelope);
}

export function decryptSessionPayload(rawEnvelope: string, secret: string): string {
  const envelope = JSON.parse(rawEnvelope) as EncryptedEnvelope;
  const key = deriveKey(secret);
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(envelope.iv, "base64")
  );
  decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

function getLocalSessionPath(sessionName: string): string {
  const safeName = sessionName.replace(/[^a-zA-Z0-9._-]/g, "_");
  return path.join(process.cwd(), ".baileys-sessions", `${safeName}.enc.json`);
}

function getStorageObjectPath(sessionName: string): string {
  const safeName = sessionName.replace(/[^a-zA-Z0-9._-]/g, "_");
  return `baileys-sessions/${safeName}.enc.json`;
}

async function readEncryptedSessionRaw(sessionName: string): Promise<string | null> {
  const cfg = getConfig();
  if (cfg.hasValidSupabase && !cfg.demoMode) {
    try {
      const supabase = createServiceSupabaseClient();
      const { data, error } = await supabase.storage
        .from(cfg.supabaseStorageBucket)
        .download(getStorageObjectPath(sessionName));
      if (!error && data) {
        return await data.text();
      }
    } catch {
      // Fall back to local encrypted store if storage object missing
    }
  }

  const localPath = getLocalSessionPath(sessionName);
  if (fs.existsSync(localPath)) {
    return fs.readFileSync(localPath, "utf8");
  }
  return null;
}

async function writeEncryptedSessionRaw(sessionName: string, encrypted: string): Promise<"supabase_storage" | "local_encrypted"> {
  const cfg = getConfig();
  const localPath = getLocalSessionPath(sessionName);
  fs.mkdirSync(path.dirname(localPath), { recursive: true });
  fs.writeFileSync(localPath, encrypted, "utf8");

  if (cfg.hasValidSupabase && !cfg.demoMode) {
    try {
      const supabase = createServiceSupabaseClient();
      const { error } = await supabase.storage
        .from(cfg.supabaseStorageBucket)
        .upload(getStorageObjectPath(sessionName), Buffer.from(encrypted, "utf8"), {
          contentType: "application/json",
          upsert: true,
        });
      if (!error) return "supabase_storage";
    } catch {
      // Local encrypted copy already written
    }
  }
  return "local_encrypted";
}

export async function clearPersistedBaileysSession(sessionName: string): Promise<void> {
  const cfg = getConfig();
  const localPath = getLocalSessionPath(sessionName);
  if (fs.existsSync(localPath)) {
    fs.unlinkSync(localPath);
  }
  if (cfg.hasValidSupabase && !cfg.demoMode) {
    try {
      const supabase = createServiceSupabaseClient();
      await supabase.storage
        .from(cfg.supabaseStorageBucket)
        .remove([getStorageObjectPath(sessionName)]);
    } catch {
      // Ignore missing remote object
    }
  }
}

export async function hasPersistedBaileysSession(sessionName: string): Promise<boolean> {
  const raw = await readEncryptedSessionRaw(sessionName);
  return Boolean(raw);
}

export async function useEncryptedBaileysAuthState(sessionName: string): Promise<{
  state: AuthenticationState;
  storageBackend: "supabase_storage" | "local_encrypted";
  saveCreds: () => Promise<void>;
  clearSession: () => Promise<void>;
}> {
  const cfg = getConfig();
  const secret = cfg.whatsapp.baileys.sessionSecret;
  let storageBackend: "supabase_storage" | "local_encrypted" =
    cfg.hasValidSupabase && !cfg.demoMode ? "supabase_storage" : "local_encrypted";

  let blob: PersistedSessionBlob = {
    creds: initAuthCreds(),
    keys: {},
  };

  const existingRaw = await readEncryptedSessionRaw(sessionName);
  if (existingRaw) {
    try {
      const decrypted = decryptSessionPayload(existingRaw, secret);
      const parsed = JSON.parse(decrypted, BufferJSON.reviver) as PersistedSessionBlob;
      if (parsed?.creds) {
        blob = {
          creds: parsed.creds,
          keys: parsed.keys ?? {},
        };
      }
    } catch {
      // Corrupt or rotated key -> start fresh auth state
      blob = { creds: initAuthCreds(), keys: {} };
    }
  }

  let writeChain = Promise.resolve();
  const persist = async () => {
    writeChain = writeChain.then(async () => {
      const serialized = JSON.stringify(blob, BufferJSON.replacer);
      const encrypted = encryptSessionPayload(serialized, secret);
      storageBackend = await writeEncryptedSessionRaw(sessionName, encrypted);
    });
    await writeChain;
  };

  const state: AuthenticationState = {
    creds: blob.creds,
    keys: {
      get: async <T extends keyof SignalDataTypeMap>(type: T, ids: string[]) => {
        const result: { [id: string]: SignalDataTypeMap[T] } = {};
        const category = blob.keys[type] ?? {};
        for (const id of ids) {
          let value = category[id];
          if (type === "app-state-sync-key" && value) {
            value = proto.Message.AppStateSyncKeyData.fromObject(
              value as Record<string, unknown>
            );
          }
          if (value !== undefined && value !== null) {
            result[id] = value as SignalDataTypeMap[T];
          }
        }
        return result;
      },
      set: async (data: SignalDataSet) => {
        for (const category of Object.keys(data) as Array<keyof SignalDataTypeMap>) {
          const entries = data[category];
          if (!entries) continue;
          if (!blob.keys[category]) {
            blob.keys[category] = {};
          }
          for (const id of Object.keys(entries)) {
            const val = entries[id];
            if (val === null || val === undefined) {
              delete blob.keys[category][id];
            } else {
              blob.keys[category][id] = val;
            }
          }
        }
        await persist();
      },
    },
  };

  return {
    state,
    storageBackend,
    saveCreds: persist,
    clearSession: () => clearPersistedBaileysSession(sessionName),
  };
}
