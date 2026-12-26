// Static configuration. Storage keys and default options match the original
// MyPass extension and v2.0.0 so stored data and generated passwords stay
// compatible.
export const OPTIONS_KEY = '##mypass_options##';
export const SALT_KEY = '##salt##';
export const THEME_KEY = '##mypass_theme##';
export const ONESHALLPASS_TAG = 'OneShallPass v2.0';

export const PW_MIN_SIZE = 8;
export const PW_MAX_SIZE = 20;

export const DEFAULT_OPTIONS = Object.freeze({
  nsym: 0,
  len: 16,
  gen: 1,
  hashes: 8,
});

export const SYMBOL_RANGE = [0, 1, 2, 3];
export const LENGTH_RANGE = Array.from(
  { length: PW_MAX_SIZE - PW_MIN_SIZE + 1 },
  (_, i) => i + PW_MIN_SIZE,
);
export const GENERATION_RANGE = Array.from({ length: 20 }, (_, i) => i + 1);
export const HASH_RANGE = Array.from({ length: 16 }, (_, i) => i + 1);

export const config = {
  options_key: OPTIONS_KEY,
  salt_key: SALT_KEY,
  theme_key: THEME_KEY,
  options: {
    default: { ...DEFAULT_OPTIONS },
  },
  pw: {
    min_size: PW_MIN_SIZE,
    max_size: PW_MAX_SIZE,
  },
};
