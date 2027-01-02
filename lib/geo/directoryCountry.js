// Browsing preferences are independent of residence and geographic redirects.
export const DIRECTORY_COOKIE = 'appofa_directory_country';
export const directoryCountry = value => ['RO', 'CY', 'ALL'].includes(value) ? value : 'GR';
