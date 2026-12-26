import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  OPTIONS_KEY,
  SALT_KEY,
  THEME_KEY,
  ONESHALLPASS_TAG,
  DEFAULT_OPTIONS,
} from '../chrome-mv3/js/config.js';
import { pack } from '../chrome-mv3/js/msgpack.js';
import { PasswdGenerator } from '../chrome-mv3/js/passwdgen.js';
import { host2domain, parse_site } from '../chrome-mv3/js/util.js';
import {
  createLocalStorageBackend,
  isInternalKey,
  parseOptions,
  serializeOptions,
} from '../chrome-mv3/js/storage.js';

// Ground-truth vectors from original 2014 MyPass / OneShallPass v2.0 (cyfdecyf/mypass).
const GOLDEN_VECTORS = [
  {
    name: 'default',
    input: {
      site: 'example.com',
      salt: 'user@example.com',
      passphrase: 'correct horse battery staple',
      itercnt: 256,
      num_symbol: 0,
      length: 16,
      generation: 1,
    },
    derivedKeyHex:
      '0ad76fe74106568a3a3ba781275e72e54250579df8a5a71db5be579a0302a5c7dba5e0a27115600c03cf328f66296dbe1b638eb6476151ca8e6fea9be9eb0870',
    hmacInputBytes_i0: [
      149, 177, 79, 110, 101, 83, 104, 97, 108, 108, 80, 97, 115, 115, 32, 118,
      50, 46, 48, 176, 117, 115, 101, 114, 64, 101, 120, 97, 109, 112, 108, 101,
      46, 99, 111, 109, 171, 101, 120, 97, 109, 112, 108, 101, 46, 99, 111, 109,
      1, 0,
    ],
    password: '9xYqNl0SYTgec0WW',
  },
  {
    name: 'symbols-2',
    input: {
      site: 'github.com',
      salt: 'user@example.com',
      passphrase: 'correct horse battery staple',
      itercnt: 256,
      num_symbol: 2,
      length: 16,
      generation: 1,
    },
    derivedKeyHex:
      '0ad76fe74106568a3a3ba781275e72e54250579df8a5a71db5be579a0302a5c7dba5e0a27115600c03cf328f66296dbe1b638eb6476151ca8e6fea9be9eb0870',
    hmacInputBytes_i0: [
      149, 177, 79, 110, 101, 83, 104, 97, 108, 108, 80, 97, 115, 115, 32, 118,
      50, 46, 48, 176, 117, 115, 101, 114, 64, 101, 120, 97, 109, 112, 108, 101,
      46, 99, 111, 109, 170, 103, 105, 116, 104, 117, 98, 46, 99, 111, 109, 1,
      0,
    ],
    password: '$3=ttJErIITHXeXn',
  },
  {
    name: 'gen-3-len-20',
    input: {
      site: 'mail.google.com',
      salt: 'user@example.com',
      passphrase: 'correct horse battery staple',
      itercnt: 256,
      num_symbol: 1,
      length: 20,
      generation: 3,
    },
    derivedKeyHex:
      '0ad76fe74106568a3a3ba781275e72e54250579df8a5a71db5be579a0302a5c7dba5e0a27115600c03cf328f66296dbe1b638eb6476151ca8e6fea9be9eb0870',
    hmacInputBytes_i0: [
      149, 177, 79, 110, 101, 83, 104, 97, 108, 108, 80, 97, 115, 115, 32, 118,
      50, 46, 48, 176, 117, 115, 101, 114, 64, 101, 120, 97, 109, 112, 108, 101,
      46, 99, 111, 109, 175, 109, 97, 105, 108, 46, 103, 111, 111, 103, 108,
      101, 46, 99, 111, 109, 3, 0,
    ],
    password: 'K.Ut4usBCYCMwDiPUvp7',
  },
  {
    name: 'hashes-10',
    input: {
      site: 'news.ycombinator.com',
      salt: 'user@example.com',
      passphrase: 'correct horse battery staple',
      itercnt: 1024,
      num_symbol: 0,
      length: 16,
      generation: 1,
    },
    derivedKeyHex:
      '847874cd6cd357b21afd385fde01db6e106a6b2457663b408a20937554bc150e2c594dbf770415540f23e403b6421467eb5a5e03e68a569f571a4396bc38f17d',
    hmacInputBytes_i0: [
      149, 177, 79, 110, 101, 83, 104, 97, 108, 108, 80, 97, 115, 115, 32, 118,
      50, 46, 48, 176, 117, 115, 101, 114, 64, 101, 120, 97, 109, 112, 108, 101,
      46, 99, 111, 109, 180, 110, 101, 119, 115, 46, 121, 99, 111, 109, 98, 105,
      110, 97, 116, 111, 114, 46, 99, 111, 109, 1, 0,
    ],
    password: '6FwEE7CpM6DxWUxx',
  },
  {
    name: 'utf8-passphrase',
    input: {
      site: 'example.com',
      salt: 'user@example.com',
      passphrase: 'pässwörd 你好',
      itercnt: 256,
      num_symbol: 0,
      length: 16,
      generation: 1,
    },
    derivedKeyHex:
      '0b992304f8bbe1e066c751f8e74eb4b417a3b5ec00eba918108d41eb1187d4f0f758f22ff911a0dfc958f51e2aaf805e506da8afbef50464cbfecca38e9a81ae',
    hmacInputBytes_i0: [
      149, 177, 79, 110, 101, 83, 104, 97, 108, 108, 80, 97, 115, 115, 32, 118,
      50, 46, 48, 176, 117, 115, 101, 114, 64, 101, 120, 97, 109, 112, 108, 101,
      46, 99, 111, 109, 171, 101, 120, 97, 109, 112, 108, 101, 46, 99, 111, 109,
      1, 0,
    ],
    password: 'UV2eUBnazd3lz7jd',
  },
  {
    name: 'space-passphrase',
    input: {
      site: 'example.com',
      salt: 'user@example.com',
      passphrase: 'a b c',
      itercnt: 256,
      num_symbol: 0,
      length: 16,
      generation: 1,
    },
    derivedKeyHex:
      '0272c6393b027861935a3cd02b89946c0586cb6b393fe3074df526ecb566f5d664569817ae0eb6a0bb8718b1c307740be9533b7386fd418a8d9cd0d7a3540896',
    hmacInputBytes_i0: [
      149, 177, 79, 110, 101, 83, 104, 97, 108, 108, 80, 97, 115, 115, 32, 118,
      50, 46, 48, 176, 117, 115, 101, 114, 64, 101, 120, 97, 109, 112, 108, 101,
      46, 99, 111, 109, 171, 101, 120, 97, 109, 112, 108, 101, 46, 99, 111, 109,
      1, 0,
    ],
    password: 'Eq74tFL749I7viPd',
  },
];

function createMemoryLocalStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key(i) {
      return Array.from(map.keys())[i] ?? null;
    },
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
  };
}

describe('golden vectors — 2014 MyPass compatibility', () => {
  for (const v of GOLDEN_VECTORS) {
    it(`matches derived key, msgpack bytes, and password for ${v.name}`, async () => {
      const gen = new PasswdGenerator();
      const key = await gen.run_key_derivation(v.input.salt, v.input.passphrase, v.input.itercnt);
      assert.equal(Buffer.from(key).toString('hex'), v.derivedKeyHex);

      const packed = Array.from(
        pack([ONESHALLPASS_TAG, v.input.salt, v.input.site, v.input.generation, 0]),
      );
      assert.deepEqual(packed, v.hmacInputBytes_i0);

      const password = await gen.generate(v.input);
      assert.equal(password, v.password);
    });
  }

  it('matches chrome-mv3 README regression vectors', async () => {
    const gen = new PasswdGenerator();
    const base = {
      salt: 'a@b.com',
      passphrase: 'correct horse battery staple',
      site: 'google.com',
      length: 16,
      generation: 1,
      itercnt: 1 << 8,
    };
    assert.equal(await gen.generate({ ...base, num_symbol: 0 }), 'Vw2VgNXFa3CUcyK0');
    assert.equal(await gen.generate({ ...base, num_symbol: 1 }), ';w2VgNXFa3CUcyK0');
    assert.equal(await gen.generate({ ...base, num_symbol: 2 }), ';w2;gNXFa3CUcyK0');
  });

  it('keeps purepack@0.0.16 raw16 encoding (0xda) for 32-byte strings', () => {
    const bytes = pack(['a'.repeat(32)]);
    assert.deepEqual(Array.from(bytes.slice(0, 4)), [0x91, 0xda, 0x00, 0x20]);
  });

  it('clearCache() drops cached derived key state', async () => {
    const gen = new PasswdGenerator();
    await gen.derive_web_pw_key('a@b.com', 'pass', 16);
    assert.equal(gen.salt, 'a@b.com');
    assert.ok(gen.web_pw_key);

    gen.clearCache();
    assert.equal(gen.salt, undefined);
    assert.equal(gen.passphrase, undefined);
    assert.equal(gen.itercnt, undefined);
    assert.equal(gen.web_pw_key, undefined);
  });
});

describe('site parsing — util.js', () => {
  it('reduces hostnames to registrable domains', () => {
    assert.equal(host2domain('mail.google.com'), 'google.com');
    assert.equal(host2domain('a.b.example.co.uk'), 'example.co.uk');
    assert.equal(host2domain('sub.domain.edu.cn'), 'domain.edu.cn');
    assert.equal(host2domain('www.tsinghua.com.cn'), 'tsinghua.com.cn');
    assert.equal(host2domain('127.0.0.1'), '');
    assert.equal(host2domain('192.168.1.10'), '');
    assert.equal(host2domain('localhost'), '');
    assert.equal(host2domain(''), '');
  });

  it('extracts site names from URLs and ignores internal/local schemes', () => {
    assert.equal(parse_site('https://github.com/YingshuoTao/mypass-ng'), 'github.com');
    assert.equal(parse_site('https://sub.example.co.uk/login?next=/'), 'example.co.uk');
    assert.equal(parse_site('http://10.0.0.1:8080/admin'), '');
    assert.equal(parse_site('chrome://extensions/'), '');
    assert.equal(parse_site('file:///tmp/test.html'), '');
    assert.equal(parse_site('not a valid url'), '');
    assert.equal(parse_site(''), '');
  });
});

describe('options parsing and serialization — storage.js', () => {
  it('parses legacy 1.x string options and v2.0 numeric options identically', () => {
    const legacy = JSON.stringify({ nsym: '2', len: '18', gen: '3', hashes: '10', uname: 'alice' });
    const modern = JSON.stringify({ nsym: 2, len: 18, gen: 3, hashes: 10, uname: 'alice' });
    const expected = { nsym: 2, len: 18, gen: 3, hashes: 10, uname: 'alice' };
    assert.deepEqual(parseOptions(legacy), expected);
    assert.deepEqual(parseOptions(modern), expected);
  });

  it('fills missing fields from defaults and safely handles invalid JSON', () => {
    const partial = JSON.stringify({ nsym: '1', len: '12', hashes: '9' });
    assert.deepEqual(parseOptions(partial), { nsym: 1, len: 12, gen: 1, hashes: 9 });
    assert.deepEqual(parseOptions('{invalid-json'), { ...DEFAULT_OPTIONS });
    assert.deepEqual(parseOptions(null), { ...DEFAULT_OPTIONS });
    assert.deepEqual(parseOptions(JSON.stringify({ nsym: 1 }), { nsym: 0, len: 14, gen: 4, hashes: 12 }), {
      nsym: 1,
      len: 14,
      gen: 4,
      hashes: 12,
    });
  });

  it('serializes numbers cleanly and omits empty uname', () => {
    assert.equal(
      serializeOptions({ nsym: '1', len: '20', gen: '2', hashes: '8', uname: '' }),
      JSON.stringify({ nsym: 1, len: 20, gen: 2, hashes: 8 }),
    );
    assert.equal(
      serializeOptions({ nsym: 2, len: 16, gen: 1, hashes: 9, uname: 'bob@example.com' }),
      JSON.stringify({ nsym: 2, len: 16, gen: 1, hashes: 9, uname: 'bob@example.com' }),
    );
  });
});

describe('LocalStorageBackend — storage.js', () => {
  it('stores salt and site entries, sorts alphabetically, and filters internal keys', async () => {
    const mem = createMemoryLocalStorage();
    const store = createLocalStorageBackend(mem);

    assert.equal(isInternalKey(OPTIONS_KEY), true);
    assert.equal(isInternalKey(SALT_KEY), true);
    assert.equal(isInternalKey(THEME_KEY), true);
    assert.equal(isInternalKey('github.com'), false);

    assert.equal(store.getSalt(), null);
    store.setSalt('a@b.com');
    assert.equal(store.getSalt(), 'a@b.com');

    mem.setItem(THEME_KEY, 'dark');
    await store.set(OPTIONS_KEY, serializeOptions({ nsym: 0, len: 16, gen: 1, hashes: 8 }));
    await store.set('zeta.org', serializeOptions({ nsym: 1, len: 16, gen: 1, hashes: 8 }));
    await store.set('alpha.com', serializeOptions({ nsym: 2, len: 14, gen: 2, hashes: 9, uname: 'alice' }));

    assert.deepEqual(await store.allSites(), ['alpha.com', 'zeta.org']);
    assert.equal(await store.get('missing.com'), null);
    assert.deepEqual(parseOptions(await store.get('alpha.com')), {
      nsym: 2,
      len: 14,
      gen: 2,
      hashes: 9,
      uname: 'alice',
    });

    await store.remove('alpha.com');
    assert.deepEqual(await store.allSites(), ['zeta.org']);

    const entries = await store.allEntries();
    assert.equal(entries[SALT_KEY], 'a@b.com');
    assert.equal(entries[THEME_KEY], 'dark');
    assert.ok(entries[OPTIONS_KEY]);
    assert.ok(entries['zeta.org']);
  });
});
