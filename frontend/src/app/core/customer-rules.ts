/** Shared customer form rules (customer form + new customer on the enquiry form). Mirrors CustomerController::validated. */
export type CustomerType = 'Private' | 'Company';
export const CUSTOMER_TYPES: { value: CustomerType; label: string; hint: string }[] = [
  { value: 'Private', label: 'Type A · Private', hint: 'Individual client' },
  { value: 'Company', label: 'Type B · Company', hint: 'Business or organisation' },
];
/** KRA PIN: one letter, 9 digits, one letter (e.g. A123456789Z). */
export const KRA_PIN = /^[A-Z][0-9]{9}[A-Z]$/;
const PHONE = /^\+?[0-9\s\-()]{7,20}$/;

export function normaliseKra(v: string | null | undefined): string {
  return (v ?? '').toUpperCase().replace(/\s+/g, '');
}

export interface CustomerModel {
  customer_type: CustomerType; customer_name: string; company_name: string; kra_pin: string; phone_number: string;
  email: string; location: string; address: string;
  payment_contact_name: string; payment_contact_phone: string; payment_location: string;
}

export function blankCustomer(): CustomerModel {
  return { customer_type: 'Private', customer_name: '', company_name: '', kra_pin: '', phone_number: '', email: '', location: '', address: '',
    payment_contact_name: '', payment_contact_phone: '', payment_location: '' };
}

export function validateCustomer(m: CustomerModel): Record<string, string> {
  const err: Record<string, string> = {};
  if (m.customer_type === 'Company') {
    if (!m.company_name.trim()) err['company_name'] = 'Company name is required';
  } else if (!m.customer_name.trim()) err['customer_name'] = 'Name of client is required';
  m.kra_pin = normaliseKra(m.kra_pin);
  if (!m.kra_pin) err['kra_pin'] = m.customer_type === 'Company' ? 'KRA PIN is required' : 'KRA / iTax PIN is required';
  else if (!KRA_PIN.test(m.kra_pin)) err['kra_pin'] = 'Use 1 letter, 9 digits, 1 letter (e.g. A123456789Z)';
  if (!m.phone_number.trim()) err['phone_number'] = 'Phone number is required';
  else if (!PHONE.test(m.phone_number.trim())) err['phone_number'] = 'Enter a valid phone number';
  if (m.email && !/^\S+@\S+\.\S+$/.test(m.email)) err['email'] = 'Enter a valid email';
  if (m.payment_contact_phone && !PHONE.test(m.payment_contact_phone.trim())) err['payment_contact_phone'] = 'Enter a valid phone number';
  return err;
}
