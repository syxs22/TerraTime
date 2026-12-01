export type RegionName = 'Americas' | 'Europe' | 'Africa' | 'Asia' | 'Oceania';

export interface WorldCity {
  id: string;
  name: string;
  country: string;
  region: RegionName;
  timeZone: string;
  lat: number;
  lon: number;
  isMajor?: boolean;
}

export const WORLD_CITIES: WorldCity[] = [
  // Americas
  { id: 'adak', name: 'Adak, AK', country: 'United States', region: 'Americas', timeZone: 'America/Adak', lat: 51.8800, lon: -176.6581 },
  { id: 'nome', name: 'Nome, AK', country: 'United States', region: 'Americas', timeZone: 'America/Nome', lat: 64.5011, lon: -165.4064 },
  { id: 'honolulu', name: 'Honolulu', country: 'United States', region: 'Americas', timeZone: 'Pacific/Honolulu', lat: 21.3069, lon: -157.8583, isMajor: true },
  { id: 'anchorage', name: 'Anchorage', country: 'United States', region: 'Americas', timeZone: 'America/Anchorage', lat: 61.2181, lon: -149.9003, isMajor: true },
  { id: 'yakutat', name: 'Yakutat, AK', country: 'United States', region: 'Americas', timeZone: 'America/Yakutat', lat: 59.5469, lon: -139.7272 },
  { id: 'sitka', name: 'Sitka, AK', country: 'United States', region: 'Americas', timeZone: 'America/Sitka', lat: 57.1764, lon: -135.3019 },
  { id: 'juneau', name: 'Juneau, AK', country: 'United States', region: 'Americas', timeZone: 'America/Juneau', lat: 58.3019, lon: -134.4197 },
  { id: 'metlakatla', name: 'Metlakatla, AK', country: 'United States', region: 'Americas', timeZone: 'America/Metlakatla', lat: 55.1269, lon: -131.5764 },
  { id: 'vancouver', name: 'Vancouver', country: 'Canada', region: 'Americas', timeZone: 'America/Vancouver', lat: 49.2827, lon: -123.1207 },
  { id: 'san-francisco', name: 'San Francisco', country: 'United States', region: 'Americas', timeZone: 'America/Los_Angeles', lat: 37.7749, lon: -122.4194, isMajor: true },
  { id: 'los-angeles', name: 'Los Angeles', country: 'United States', region: 'Americas', timeZone: 'America/Los_Angeles', lat: 34.0522, lon: -118.2437 },
  { id: 'boise', name: 'Boise, ID', country: 'United States', region: 'Americas', timeZone: 'America/Boise', lat: 43.6136, lon: -116.2025 },
  { id: 'phoenix', name: 'Phoenix', country: 'United States', region: 'Americas', timeZone: 'America/Phoenix', lat: 33.4484, lon: -112.0740 },
  { id: 'tijuana', name: 'Tijuana', country: 'Mexico', region: 'Americas', timeZone: 'America/Tijuana', lat: 32.5149, lon: -117.0382 },
  { id: 'hermosillo', name: 'Hermosillo', country: 'Mexico', region: 'Americas', timeZone: 'America/Hermosillo', lat: 29.0729, lon: -110.9559 },
  { id: 'mazatlan', name: 'Mazatlan', country: 'Mexico', region: 'Americas', timeZone: 'America/Mazatlan', lat: 23.2494, lon: -106.4111 },
  { id: 'ciudad-juarez', name: 'Ciudad Juarez', country: 'Mexico', region: 'Americas', timeZone: 'America/Ciudad_Juarez', lat: 31.6904, lon: -106.4245 },
  { id: 'chihuahua', name: 'Chihuahua', country: 'Mexico', region: 'Americas', timeZone: 'America/Chihuahua', lat: 28.6330, lon: -106.0691 },
  { id: 'bahia-banderas', name: 'Bahia de Banderas', country: 'Mexico', region: 'Americas', timeZone: 'America/Bahia_Banderas', lat: 20.8050, lon: -105.3110 },
  { id: 'denver', name: 'Denver', country: 'United States', region: 'Americas', timeZone: 'America/Denver', lat: 39.7392, lon: -104.9903, isMajor: true },
  { id: 'beulah', name: 'Beulah, ND', country: 'United States', region: 'Americas', timeZone: 'America/North_Dakota/Beulah', lat: 47.2642, lon: -101.7778 },
  { id: 'new-salem', name: 'New Salem, ND', country: 'United States', region: 'Americas', timeZone: 'America/North_Dakota/New_Salem', lat: 46.8450, lon: -101.4108 },
  { id: 'center', name: 'Center, ND', country: 'United States', region: 'Americas', timeZone: 'America/North_Dakota/Center', lat: 47.1164, lon: -101.2992 },
  { id: 'ojinaga', name: 'Ojinaga', country: 'Mexico', region: 'Americas', timeZone: 'America/Ojinaga', lat: 29.5667, lon: -104.4167 },
  { id: 'monterrey', name: 'Monterrey', country: 'Mexico', region: 'Americas', timeZone: 'America/Monterrey', lat: 25.6866, lon: -100.3161 },
  { id: 'mexico-city', name: 'Mexico City', country: 'Mexico', region: 'Americas', timeZone: 'America/Mexico_City', lat: 19.4326, lon: -99.1332, isMajor: true },
  { id: 'matamoros', name: 'Matamoros', country: 'Mexico', region: 'Americas', timeZone: 'America/Matamoros', lat: 25.8690, lon: -97.5027 },
  { id: 'merida', name: 'Merida', country: 'Mexico', region: 'Americas', timeZone: 'America/Merida', lat: 20.9674, lon: -89.5926 },
  { id: 'cancun', name: 'Cancun', country: 'Mexico', region: 'Americas', timeZone: 'America/Cancun', lat: 21.1619, lon: -86.8515 },
  { id: 'chicago', name: 'Chicago', country: 'United States', region: 'Americas', timeZone: 'America/Chicago', lat: 41.8781, lon: -87.6298, isMajor: true },
  { id: 'menominee', name: 'Menominee, MI', country: 'United States', region: 'Americas', timeZone: 'America/Menominee', lat: 45.1078, lon: -87.6142 },
  { id: 'vincennes', name: 'Vincennes, IN', country: 'United States', region: 'Americas', timeZone: 'America/Indiana/Vincennes', lat: 38.6772, lon: -87.5286 },
  { id: 'petersburg', name: 'Petersburg, IN', country: 'United States', region: 'Americas', timeZone: 'America/Indiana/Petersburg', lat: 38.4919, lon: -87.2786 },
  { id: 'tell-city', name: 'Tell City, IN', country: 'United States', region: 'Americas', timeZone: 'America/Indiana/Tell_City', lat: 37.9531, lon: -86.7614 },
  { id: 'knox', name: 'Knox, IN', country: 'United States', region: 'Americas', timeZone: 'America/Indiana/Knox', lat: 41.2958, lon: -86.6250 },
  { id: 'winamac', name: 'Winamac, IN', country: 'United States', region: 'Americas', timeZone: 'America/Indiana/Winamac', lat: 41.0514, lon: -86.6031 },
  { id: 'marengo', name: 'Marengo, IN', country: 'United States', region: 'Americas', timeZone: 'America/Indiana/Marengo', lat: 38.3756, lon: -86.3447 },
  { id: 'indianapolis', name: 'Indianapolis, IN', country: 'United States', region: 'Americas', timeZone: 'America/Indiana/Indianapolis', lat: 39.7683, lon: -86.1581 },
  { id: 'louisville', name: 'Louisville, KY', country: 'United States', region: 'Americas', timeZone: 'America/Kentucky/Louisville', lat: 38.2542, lon: -85.7594 },
  { id: 'vevay', name: 'Vevay, IN', country: 'United States', region: 'Americas', timeZone: 'America/Indiana/Vevay', lat: 38.7478, lon: -85.0672 },
  { id: 'monticello', name: 'Monticello, KY', country: 'United States', region: 'Americas', timeZone: 'America/Kentucky/Monticello', lat: 36.8297, lon: -84.8492 },
  { id: 'detroit', name: 'Detroit, MI', country: 'United States', region: 'Americas', timeZone: 'America/Detroit', lat: 42.3314, lon: -83.0458 },
  { id: 'bogota', name: 'Bogota', country: 'Colombia', region: 'Americas', timeZone: 'America/Bogota', lat: 4.7110, lon: -74.0721 },
  { id: 'lima', name: 'Lima', country: 'Peru', region: 'Americas', timeZone: 'America/Lima', lat: -12.0464, lon: -77.0428, isMajor: true },
  { id: 'toronto', name: 'Toronto', country: 'Canada', region: 'Americas', timeZone: 'America/Toronto', lat: 43.6532, lon: -79.3832 },
  { id: 'new-york', name: 'New York', country: 'United States', region: 'Americas', timeZone: 'America/New_York', lat: 40.7128, lon: -74.0060, isMajor: true },
  { id: 'san-juan', name: 'San Juan', country: 'United States (Puerto Rico)', region: 'Americas', timeZone: 'America/Puerto_Rico', lat: 18.4683, lon: -66.1061 },
  { id: 'charlotte-amalie', name: 'Charlotte Amalie', country: 'United States (U.S. Virgin Islands)', region: 'Americas', timeZone: 'America/St_Thomas', lat: 18.3500, lon: -64.9333 },
  { id: 'caracas', name: 'Caracas', country: 'Venezuela', region: 'Americas', timeZone: 'America/Caracas', lat: 10.4806, lon: -66.9036 },
  { id: 'santiago', name: 'Santiago', country: 'Chile', region: 'Americas', timeZone: 'America/Santiago', lat: -33.4489, lon: -70.6693, isMajor: true },
  { id: 'halifax', name: 'Halifax', country: 'Canada', region: 'Americas', timeZone: 'America/Halifax', lat: 44.6488, lon: -63.5752 },
  { id: 'st-johns', name: "St. John's", country: 'Canada', region: 'Americas', timeZone: 'America/St_Johns', lat: 47.5615, lon: -52.7126 },
  { id: 'buenos-aires', name: 'Buenos Aires', country: 'Argentina', region: 'Americas', timeZone: 'America/Argentina/Buenos_Aires', lat: -34.6037, lon: -58.3816, isMajor: true },
  { id: 'sao-paulo', name: 'Sao Paulo', country: 'Brazil', region: 'Americas', timeZone: 'America/Sao_Paulo', lat: -23.5505, lon: -46.6333, isMajor: true },
  { id: 'nuuk', name: 'Nuuk', country: 'Greenland', region: 'Americas', timeZone: 'America/Nuuk', lat: 64.1814, lon: -51.6941 },

  // Europe
  { id: 'reykjavik', name: 'Reykjavik', country: 'Iceland', region: 'Europe', timeZone: 'Atlantic/Reykjavik', lat: 64.1466, lon: -21.9426, isMajor: true },
  { id: 'lisbon', name: 'Lisbon', country: 'Portugal', region: 'Europe', timeZone: 'Europe/Lisbon', lat: 38.7223, lon: -9.1393 },
  { id: 'dublin', name: 'Dublin', country: 'Ireland', region: 'Europe', timeZone: 'Europe/Dublin', lat: 53.3498, lon: -6.2603 },
  { id: 'london', name: 'London', country: 'United Kingdom', region: 'Europe', timeZone: 'Europe/London', lat: 51.5074, lon: -0.1278, isMajor: true },
  { id: 'madrid', name: 'Madrid', country: 'Spain', region: 'Europe', timeZone: 'Europe/Madrid', lat: 40.4168, lon: -3.7038 },
  { id: 'paris', name: 'Paris', country: 'France', region: 'Europe', timeZone: 'Europe/Paris', lat: 48.8566, lon: 2.3522, isMajor: true },
  { id: 'amsterdam', name: 'Amsterdam', country: 'Netherlands', region: 'Europe', timeZone: 'Europe/Amsterdam', lat: 52.3676, lon: 4.9041 },
  { id: 'zurich', name: 'Zurich', country: 'Switzerland', region: 'Europe', timeZone: 'Europe/Zurich', lat: 47.3769, lon: 8.5417 },
  { id: 'berlin', name: 'Berlin', country: 'Germany', region: 'Europe', timeZone: 'Europe/Berlin', lat: 52.5200, lon: 13.4050, isMajor: true },
  { id: 'rome', name: 'Rome', country: 'Italy', region: 'Europe', timeZone: 'Europe/Rome', lat: 41.9028, lon: 12.4964 },
  { id: 'stockholm', name: 'Stockholm', country: 'Sweden', region: 'Europe', timeZone: 'Europe/Stockholm', lat: 59.3293, lon: 18.0686 },
  { id: 'warsaw', name: 'Warsaw', country: 'Poland', region: 'Europe', timeZone: 'Europe/Warsaw', lat: 52.2297, lon: 21.0122 },
  { id: 'athens', name: 'Athens', country: 'Greece', region: 'Europe', timeZone: 'Europe/Athens', lat: 37.9838, lon: 23.7275, isMajor: true },
  { id: 'helsinki', name: 'Helsinki', country: 'Finland', region: 'Europe', timeZone: 'Europe/Helsinki', lat: 60.1699, lon: 24.9384 },
  { id: 'kyiv', name: 'Kyiv', country: 'Ukraine', region: 'Europe', timeZone: 'Europe/Kyiv', lat: 50.4501, lon: 30.5234 },
  { id: 'istanbul', name: 'Istanbul', country: 'Turkey', region: 'Europe', timeZone: 'Europe/Istanbul', lat: 41.0082, lon: 28.9784, isMajor: true },
  { id: 'moscow', name: 'Moscow', country: 'Russia', region: 'Europe', timeZone: 'Europe/Moscow', lat: 55.7558, lon: 37.6173, isMajor: true },

  // Africa
  { id: 'praia', name: 'Praia', country: 'Cabo Verde', region: 'Africa', timeZone: 'Atlantic/Cape_Verde', lat: 14.9330, lon: -23.5133 },
  { id: 'dakar', name: 'Dakar', country: 'Senegal', region: 'Africa', timeZone: 'Africa/Dakar', lat: 14.7167, lon: -17.4677 },
  { id: 'casablanca', name: 'Casablanca', country: 'Morocco', region: 'Africa', timeZone: 'Africa/Casablanca', lat: 33.5731, lon: -7.5898, isMajor: true },
  { id: 'accra', name: 'Accra', country: 'Ghana', region: 'Africa', timeZone: 'Africa/Accra', lat: 5.6037, lon: -0.1870 },
  { id: 'lagos', name: 'Lagos', country: 'Nigeria', region: 'Africa', timeZone: 'Africa/Lagos', lat: 6.5244, lon: 3.3792, isMajor: true },
  { id: 'tunis', name: 'Tunis', country: 'Tunisia', region: 'Africa', timeZone: 'Africa/Tunis', lat: 36.8065, lon: 10.1815 },
  { id: 'cairo', name: 'Cairo', country: 'Egypt', region: 'Africa', timeZone: 'Africa/Cairo', lat: 30.0444, lon: 31.2357, isMajor: true },
  { id: 'johannesburg', name: 'Johannesburg', country: 'South Africa', region: 'Africa', timeZone: 'Africa/Johannesburg', lat: -26.2041, lon: 28.0473, isMajor: true },
  { id: 'cape-town', name: 'Cape Town', country: 'South Africa', region: 'Africa', timeZone: 'Africa/Johannesburg', lat: -33.9249, lon: 18.4241 },
  { id: 'nairobi', name: 'Nairobi', country: 'Kenya', region: 'Africa', timeZone: 'Africa/Nairobi', lat: -1.2921, lon: 36.8219, isMajor: true },
  { id: 'addis-ababa', name: 'Addis Ababa', country: 'Ethiopia', region: 'Africa', timeZone: 'Africa/Addis_Ababa', lat: 9.0320, lon: 38.7469 },
  { id: 'port-louis', name: 'Port Louis', country: 'Mauritius', region: 'Africa', timeZone: 'Indian/Mauritius', lat: -20.1609, lon: 57.5012 },

  // Asia
  { id: 'riyadh', name: 'Riyadh', country: 'Saudi Arabia', region: 'Asia', timeZone: 'Asia/Riyadh', lat: 24.7136, lon: 46.6753 },
  { id: 'tehran', name: 'Tehran', country: 'Iran', region: 'Asia', timeZone: 'Asia/Tehran', lat: 35.6892, lon: 51.3890, isMajor: true },
  { id: 'dubai', name: 'Dubai', country: 'United Arab Emirates', region: 'Asia', timeZone: 'Asia/Dubai', lat: 25.2048, lon: 55.2708, isMajor: true },
  { id: 'baku', name: 'Baku', country: 'Azerbaijan', region: 'Asia', timeZone: 'Asia/Baku', lat: 40.4093, lon: 49.8671 },
  { id: 'kabul', name: 'Kabul', country: 'Afghanistan', region: 'Asia', timeZone: 'Asia/Kabul', lat: 34.5553, lon: 69.2075 },
  { id: 'karachi', name: 'Karachi', country: 'Pakistan', region: 'Asia', timeZone: 'Asia/Karachi', lat: 24.8607, lon: 67.0011, isMajor: true },
  { id: 'tashkent', name: 'Tashkent', country: 'Uzbekistan', region: 'Asia', timeZone: 'Asia/Tashkent', lat: 41.2995, lon: 69.2401 },
  { id: 'new-delhi', name: 'New Delhi', country: 'India', region: 'Asia', timeZone: 'Asia/Kolkata', lat: 28.6139, lon: 77.2090, isMajor: true },
  { id: 'mumbai', name: 'Mumbai', country: 'India', region: 'Asia', timeZone: 'Asia/Kolkata', lat: 19.0760, lon: 72.8777 },
  { id: 'colombo', name: 'Colombo', country: 'Sri Lanka', region: 'Asia', timeZone: 'Asia/Colombo', lat: 6.9271, lon: 79.8612 },
  { id: 'kathmandu', name: 'Kathmandu', country: 'Nepal', region: 'Asia', timeZone: 'Asia/Kathmandu', lat: 27.7172, lon: 85.3240, isMajor: true },
  { id: 'dhaka', name: 'Dhaka', country: 'Bangladesh', region: 'Asia', timeZone: 'Asia/Dhaka', lat: 23.8103, lon: 90.4125 },
  { id: 'yangon', name: 'Yangon', country: 'Myanmar', region: 'Asia', timeZone: 'Asia/Yangon', lat: 16.8661, lon: 96.1951 },
  { id: 'bangkok', name: 'Bangkok', country: 'Thailand', region: 'Asia', timeZone: 'Asia/Bangkok', lat: 13.7563, lon: 100.5018, isMajor: true },
  { id: 'jakarta', name: 'Jakarta', country: 'Indonesia', region: 'Asia', timeZone: 'Asia/Jakarta', lat: -6.2088, lon: 106.8456, isMajor: true },
  { id: 'ho-chi-minh', name: 'Ho Chi Minh City', country: 'Vietnam', region: 'Asia', timeZone: 'Asia/Ho_Chi_Minh', lat: 10.8231, lon: 106.6297 },
  { id: 'singapore', name: 'Singapore', country: 'Singapore', region: 'Asia', timeZone: 'Asia/Singapore', lat: 1.3521, lon: 103.8198, isMajor: true },
  { id: 'kuala-lumpur', name: 'Kuala Lumpur', country: 'Malaysia', region: 'Asia', timeZone: 'Asia/Kuala_Lumpur', lat: 3.1390, lon: 101.6869 },
  { id: 'hong-kong', name: 'Hong Kong', country: 'China', region: 'Asia', timeZone: 'Asia/Hong_Kong', lat: 22.3193, lon: 114.1694 },
  { id: 'beijing', name: 'Beijing', country: 'China', region: 'Asia', timeZone: 'Asia/Shanghai', lat: 39.9042, lon: 116.4074, isMajor: true },
  { id: 'shanghai', name: 'Shanghai', country: 'China', region: 'Asia', timeZone: 'Asia/Shanghai', lat: 31.2304, lon: 121.4737 },
  { id: 'taipei', name: 'Taipei', country: 'Taiwan', region: 'Asia', timeZone: 'Asia/Taipei', lat: 25.0330, lon: 121.5654 },
  { id: 'manila', name: 'Manila', country: 'Philippines', region: 'Asia', timeZone: 'Asia/Manila', lat: 14.5995, lon: 120.9842 },
  { id: 'seoul', name: 'Seoul', country: 'South Korea', region: 'Asia', timeZone: 'Asia/Seoul', lat: 37.5665, lon: 126.9780, isMajor: true },
  { id: 'tokyo', name: 'Tokyo', country: 'Japan', region: 'Asia', timeZone: 'Asia/Tokyo', lat: 35.6762, lon: 139.6503, isMajor: true },
  { id: 'vladivostok', name: 'Vladivostok', country: 'Russia', region: 'Asia', timeZone: 'Asia/Vladivostok', lat: 43.1155, lon: 131.8855 },

  // Oceania
  { id: 'perth', name: 'Perth', country: 'Australia', region: 'Oceania', timeZone: 'Australia/Perth', lat: -31.9505, lon: 115.8605, isMajor: true },
  { id: 'darwin', name: 'Darwin', country: 'Australia', region: 'Oceania', timeZone: 'Australia/Darwin', lat: -12.4634, lon: 130.8456 },
  { id: 'adelaide', name: 'Adelaide', country: 'Australia', region: 'Oceania', timeZone: 'Australia/Adelaide', lat: -34.9285, lon: 138.6007 },
  { id: 'hagatna', name: 'Hagatna', country: 'United States (Guam)', region: 'Oceania', timeZone: 'Pacific/Guam', lat: 13.4667, lon: 144.7500 },
  { id: 'saipan', name: 'Saipan', country: 'United States (Northern Mariana Islands)', region: 'Oceania', timeZone: 'Pacific/Saipan', lat: 15.2000, lon: 145.7500 },
  { id: 'sydney', name: 'Sydney', country: 'Australia', region: 'Oceania', timeZone: 'Australia/Sydney', lat: -33.8688, lon: 151.2093, isMajor: true },
  { id: 'melbourne', name: 'Melbourne', country: 'Australia', region: 'Oceania', timeZone: 'Australia/Melbourne', lat: -37.8136, lon: 144.9631 },
  { id: 'port-moresby', name: 'Port Moresby', country: 'Papua New Guinea', region: 'Oceania', timeZone: 'Pacific/Port_Moresby', lat: -9.4438, lon: 147.1803 },
  { id: 'wake-island', name: 'Wake Island', country: 'United States (Wake Island)', region: 'Oceania', timeZone: 'Pacific/Wake', lat: 19.2833, lon: 166.6167 },
  { id: 'suva', name: 'Suva', country: 'Fiji', region: 'Oceania', timeZone: 'Pacific/Fiji', lat: -18.1416, lon: 178.4419 },
  { id: 'auckland', name: 'Auckland', country: 'New Zealand', region: 'Oceania', timeZone: 'Pacific/Auckland', lat: -36.8485, lon: 174.7633, isMajor: true },
  { id: 'midway-atoll', name: 'Midway Atoll', country: 'United States (Midway Atoll)', region: 'Oceania', timeZone: 'Pacific/Midway', lat: 28.2167, lon: -177.3667 },
  { id: 'apia', name: 'Apia', country: 'Samoa', region: 'Oceania', timeZone: 'Pacific/Apia', lat: -13.8507, lon: -171.7514 },
  { id: 'pago-pago', name: 'Pago Pago', country: 'United States (American Samoa)', region: 'Oceania', timeZone: 'Pacific/Pago_Pago', lat: -14.2756, lon: -170.7020 },
  { id: 'kiritimati', name: 'Kiritimati', country: 'Kiribati', region: 'Oceania', timeZone: 'Pacific/Kiritimati', lat: 1.8721, lon: -157.4278, isMajor: true },
];

export function matchesCityQuery(city: WorldCity, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  if (
    city.name.toLowerCase().includes(q) ||
    city.country.toLowerCase().includes(q) ||
    city.timeZone.toLowerCase().includes(q)
  ) {
    return true;
  }
  const normalizedCountry = city.country.toLowerCase();
  if (
    normalizedCountry.startsWith('united states') &&
    (q === 'usa' || q === 'us' || q === 'u.s.' || q === 'eeuu' || q === 'estados unidos')
  ) {
    return true;
  }
  if (normalizedCountry === 'mexico' && (q === 'mx' || q === 'méxico')) {
    return true;
  }
  return false;
}
