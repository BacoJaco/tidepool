// Dates in this device's timezone, in the formats HTML date inputs use.

const p = (n: number) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD', for <input type="date">. */
export const localDay = (d: Date): string =>
  `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;

/** 'YYYY-MM-DDTHH:mm', for <input type="datetime-local">. */
export const localDateTime = (d: Date): string =>
  `${localDay(d)}T${p(d.getHours())}:${p(d.getMinutes())}`;
