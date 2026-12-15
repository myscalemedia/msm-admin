"use client";
import StatusSelect from "./StatusSelect";
import { setInquiryStatus } from "@/lib/actions/inquiries";
import { INQUIRY_STATUS } from "@/lib/format";

export default function InquiryStatus({ id, value }) {
  return <StatusSelect value={value} options={INQUIRY_STATUS} label="Inquiry status" onSave={(s) => setInquiryStatus(id, s)} />;
}
