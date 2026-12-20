export function eligibleField(field?: HTMLInputElement): field is HTMLInputElement {
  return (
    !!field &&
    field.isConnected &&
    field.getClientRects().length > 0 &&
    !field.disabled &&
    !field.readOnly &&
    field.inputMode === 'decimal' &&
    !field.closest('[inert], .ion-page-hidden, [aria-hidden="true"]')
  );
}

export function fillResult(
  field: HTMLInputElement,
  value: string,
  label: string,
  approve: (message: string) => boolean,
) {
  if (!eligibleField(field) || !/^-?\d+(?:\.\d+)?$/.test(value)) return false;
  if (field.maxLength > 0 && value.length > field.maxLength) return false;
  if (!approve(label + ' → ' + value + '?') || !eligibleField(field)) return false;
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}
