// Framework-agnostic core. Never import Svelte or Tauri here (enforced by ESLint).
export { t, hasMessage, type MessageKey } from './i18n/index.ts';
export * from './errors/index.ts';
export type * from './datasource/types.ts';
export {
  cleanTag,
  MAX_BUCKET_TITLE,
  MAX_ENTRY_PHOTOS,
  MAX_TAGS,
  SUGGESTED_TAGS,
} from './datasource/types.ts';
export {
  comingUp,
  finished,
  ideas,
  memoryTags,
  pickIdea,
  sortAt,
  sortBetween,
} from './bucket/bucket.ts';
export { SupabaseDataSource, AUTH_STORAGE_KEY } from './datasource/supabase.ts';
export { FakeDataSource, FakeServer } from './datasource/fake.ts';
export type { SecureStore, Notifier, FileSaver } from './platform/index.ts';
export { secureStorageAdapter } from './auth/secure-storage.ts';
export { TidepoolDB, DexieSyncCache, DexieOutboxStore, type SyncCache } from './cache/db.ts';
export { Outbox, MemoryOutboxStore, backoffDelay, type OutboxItem } from './outbox/outbox.ts';
export {
  SyncService,
  type SyncState,
  type SyncStatus,
  type IncomingHearts,
  type PartnerAnswered,
  answerOutboxHandler,
  bucketOutboxHandler,
} from './sync/sync-service.ts';
export {
  DEFAULT_NOTIFY,
  DEFAULT_QUIET,
  parseNotifyPrefs,
  parseQuietHours,
  inQuietHours,
  isPaused,
  nextLocalTime,
  pauseUntil,
} from './profile/prefs.ts';
export { DEFAULT_THEME, parseTheme, type UiMode } from './profile/theme.ts';
export type { ExportProgress } from './export/export.ts';
export {
  ACCESSORIES,
  isAccessoryId,
  isUnlocked,
  keepsakes,
  type AccessoryId,
} from './profile/accessories.ts';
export {
  AVATAR_PARTS,
  DEFAULT_COLOURS,
  MAX_SAVED,
  PAINT_H,
  PAINT_W,
  colourOf,
  isColour,
  isPlain,
  paintKey,
  parseDesign,
  type AvatarDesign,
  type AvatarPart,
  type CharacterKind,
  type SavedLook,
} from './profile/avatar.ts';
export { detectTimezone, listTimezones, isValidTimezone } from './time/timezone.ts';
export {
  OpenMeteoGeocoder,
  WEATHER_ATTRIBUTION,
  type Place,
  type Geocoder,
} from './weather/geocode.ts';
export {
  WeatherService,
  conditionFor,
  formatTemp,
  WEATHER_TTL_MS,
  type Condition,
  type CurrentWeather,
  type WeatherStore,
} from './weather/forecast.ts';
export { countdown, nextPlan, type NextPlan } from './time/countdown.ts';
export {
  preparePhoto,
  hasExif,
  PhotoError,
  browserCodec,
  type PreparedPhoto,
  type PhotoCodec,
} from './images/photo.ts';
export { actionsToday, lastTouch, heartsToday, HeartBurst, BURST_MS } from './hearts/hearts.ts';
export { createBackend, type BackendConfig } from './backend.ts';

export const APP_NAME = 'Tidepool';
