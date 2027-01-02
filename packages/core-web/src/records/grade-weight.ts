// Decimal(12, 4) v hodnocení a návrzích známek. Číslo předáváme jako
// řetězec, aby zaokrouhlení v prohlížeči nezměnilo hodnotu pro API.
export const weightDigits = { whole: 8, fraction: 4 } as const;

export function weightValue(input: string) {
  const decimal = input.trim().replace(",", ".").replace(/^\./, "0.");
  const [whole, fraction = ""] = decimal.split(".");
  if (
    !/^\d+(?:\.\d*)?$/.test(decimal) ||
    !whole ||
    whole.length > weightDigits.whole ||
    fraction.length > weightDigits.fraction ||
    Number(decimal) <= 0
  )
    return "";
  return decimal.replace(/\.$/, "");
}
