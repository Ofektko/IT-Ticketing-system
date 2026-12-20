import { expect, test } from "@playwright/test";
import { makeTicketSchema, fieldErrors, slaTargetsSchema } from "@/lib/validation";
import { NO_DESCRIPTION, parseDetails } from "@/lib/details";

const schema = makeTicketSchema(["1", "2"]);
const valid = {
  requester_name: "Test User",
  requester_email: "",
  requester_phone: "050-1234567",
  floor: "1",
  room: "101",
  category: "printer",
  description: "המדפסת לא מדפיסה",
};

test("accepts a valid request and normalizes empty e-mail to null", () => {
  const r = schema.safeParse(valid);
  expect(r.success).toBe(true);
  expect(r.data?.requester_email).toBeNull();
  expect(r.data?.category_other).toBeNull();
});

test("lower-cases the e-mail", () => {
  expect(schema.parse({ ...valid, requester_email: "Someone@Example.COM" }).requester_email).toBe("someone@example.com");
});

test("rejects a floor outside the configured list", () => {
  const r = schema.safeParse({ ...valid, floor: "9" });
  expect(r.success).toBe(false);
  expect(fieldErrors(r.error!).floor).toBe("נא לבחור קומה");
});

test("rejects a phone with letters", () => {
  const r = schema.safeParse({ ...valid, requester_phone: "abc" });
  expect(fieldErrors(r.error!).requester_phone).toBe("מספר טלפון לא תקין");
});

test("'other' needs its free-text type", () => {
  const r = schema.safeParse({ ...valid, category: "other" });
  expect(fieldErrors(r.error!).category_other).toBeTruthy();
});

test("description is required unless the type has its own fields", () => {
  expect(schema.safeParse({ ...valid, description: "" }).success).toBe(false);
  const withDetails = schema.parse({ ...valid, category: "software_install", description: "" });
  expect(withDetails.description).toBe(NO_DESCRIPTION);
});

test("parseDetails requires the type's fields", () => {
  const missing = parseDetails("software_install", {});
  expect(Object.keys(missing.errors).sort()).toEqual(["d_network", "d_software"]);
  const ok = parseDetails("software_install", { d_network: "Net", d_software: "App" });
  expect(ok.errors).toEqual({});
  expect(ok.details).toEqual({ network: "Net", software: "App" });
});

test("parseDetails for several computers on the same network", () => {
  const r = parseDetails("pc_connect", { d_count: "3", d_same_net: "yes", d_net_1: "Net" });
  expect(r.errors).toEqual({});
  expect(r.details).toEqual({ count: "3", networks: ["Net", "Net", "Net"] });
});

test("types without extra fields store no details", () => {
  expect(parseDetails("printer", {})).toEqual({ details: null, errors: {} });
});

test("slaTargetsSchema: working hours per urgency, half-hour steps", () => {
  const ok = slaTargetsSchema.safeParse({ critical: "4", high: "16", normal: "16", low: "16.5" });
  expect(ok.success && ok.data).toEqual({ critical: 4, high: 16, normal: 16, low: 16.5 });
  expect(slaTargetsSchema.safeParse({ critical: "0", high: "16", normal: "16", low: "16" }).success).toBe(false);
  expect(slaTargetsSchema.safeParse({ critical: "4.2", high: "16", normal: "16", low: "16" }).success).toBe(false);
  expect(slaTargetsSchema.safeParse({ critical: "4", high: "16", normal: "16", low: "999" }).success).toBe(false);
  expect(slaTargetsSchema.safeParse({ critical: "4", high: "16", normal: "16" }).success).toBe(false);
});
