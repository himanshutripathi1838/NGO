export function memberRole(parentRole, accountType) {
  if (accountType === undefined) return parentRole + 1;
  if (parentRole === 2) {
    if (accountType === 'crp') return 3;
    if (accountType === 'farmer') return 4;
  }
  throw Object.assign(new Error('Invalid account type for this parent.'), {status: 400});
}
