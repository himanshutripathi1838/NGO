export function ngoContact(role, data) {
  if (role !== 1) return {contactName: null, email: null};
  const contactName = typeof data.contactName === 'string' ? data.contactName.trim() : '';
  const email = typeof data.email === 'string' ? data.email.trim() : '';
  if (!contactName || contactName.length > 100) {
    throw Object.assign(new Error('Enter a contact person name (up to 100 characters).'), {status: 400});
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw Object.assign(new Error('Enter a valid contact email address.'), {status: 400});
  }
  return {contactName, email};
}
