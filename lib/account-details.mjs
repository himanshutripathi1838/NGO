export function accountDetails(role, data) {
  if (role === 4) {
    const village = typeof data.village === 'string' ? data.village.trim() : '';
    if (!village || village.length > 100) {
      throw Object.assign(new Error('Enter a village name (up to 100 characters).'), {status: 400});
    }
    return {contactName: null, email: null, village};
  }
  if (role === 0) return {contactName: null, email: null, village: null};
  const contactName = typeof data.contactName === 'string' ? data.contactName.trim() : '';
  const email = typeof data.email === 'string' ? data.email.trim() : '';
  if (!contactName || contactName.length > 100) {
    throw Object.assign(new Error('Enter a contact person name (up to 100 characters).'), {status: 400});
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw Object.assign(new Error('Enter a valid contact email address.'), {status: 400});
  }
  return {contactName, email, village: null};
}
