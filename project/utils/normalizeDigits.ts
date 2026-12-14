export const normalizeDigits = (value: string = ''): string =>
  String(value)
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

export const onlyDigits = (value: string = '', max?: number): string => {
  const digits = normalizeDigits(value).replace(/\D/g, '');
  return typeof max === 'number' ? digits.slice(0, max) : digits;
};

export const toIranMobile = (value: string = ''): string => {
  let s = onlyDigits(value);
  if (s.startsWith('0098')) s = s.slice(4);
  else if (s.startsWith('98')) s = s.slice(2);
  if (s.length === 10 && s.startsWith('9')) s = `0${s}`;
  if (s.length > 11) s = s.slice(0, 11);
  return s;
};
