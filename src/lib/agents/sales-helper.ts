import { extractSalesEnquiryWithLlm, SalesExtraction } from "@/lib/llm/provider";
import { Enquiry } from "@/lib/types/domain";

export async function extractSalesExtractionWithWrapper(
  message: string,
  enquiry?: Enquiry
): Promise<{ extraction: SalesExtraction; providerUsed: string }> {
  return extractSalesEnquiryWithLlm(message, {
    product_name: enquiry?.product_name,
    quantity: enquiry?.quantity,
    finish: enquiry?.finish,
    specifications: enquiry?.specifications,
    deadline: enquiry?.deadline,
    delivery_location: enquiry?.delivery_location,
    budget_inr: enquiry?.budget_inr,
  });
}
