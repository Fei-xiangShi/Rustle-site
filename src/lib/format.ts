export function formatSize(bytes?: number | null) {
  return bytes == null ? '' : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDate(value: string | null, locale: string) {
  return value ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value)) : '';
}
