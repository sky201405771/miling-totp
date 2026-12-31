export interface PasswordStrength {
  level: 0 | 1 | 2 | 3;
  label: string;
}

export function passwordStrength(password: string): PasswordStrength {
  if (!password) return { level: 0, label: '' };
  if (password.length < 6) return { level: 1, label: '过短' };
  let classes = 0;
  if (/[a-z]/.test(password)) classes += 1;
  if (/[A-Z]/.test(password)) classes += 1;
  if (/\d/.test(password)) classes += 1;
  if (/[^A-Za-z0-9]/.test(password)) classes += 1;
  if (password.length >= 12 && classes >= 3) return { level: 3, label: '强' };
  if (password.length >= 8 && classes >= 2) return { level: 2, label: '良好' };
  return { level: 1, label: '偏弱' };
}
