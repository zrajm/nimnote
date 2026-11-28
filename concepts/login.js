const encoder = new TextEncoder()

// Adjust to current OWASP recommendations.
const MIN_KDF = { alg: 'pbkdf2-sha256', iterations: 600000 }

function toBase64(bytes) {
    return btoa(String.fromCharCode(...bytes))
}

function fromBase64(str) {
    return Uint8Array.from(atob(str), c => c.charCodeAt(0))
}

// Reject weak parameters (protects against a malicious server).
function checkMinimumParams(prelogin) {
    const { alg, iterations } = prelogin.kdf
    if (alg !== MIN_KDF.alg || iterations < MIN_KDF.iterations) {
        throw Error('KDF parameters too weak')
    }
}

// Fetch pre-login parameters (or returned cached value).
// Expected shape:
// { salt: "<base64>",
//   kdf: { alg: "pbkdf2-sha256", iterations: 600000 } }
async function fetchPrelogin(username, { refresh = false } = {}) {
    const key = `${username}.prelogin`
    if (!refresh) {
        const cached = localStorage.getItem(key)
        if (cached !== null) { return JSON.parse(cached) }
    }
    const reply = await fetch("/prelogin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user: username }),
    })
    if (!reply.ok) { throw Error("Prelogin failed") }
    const prelogin = await reply.json()
    localStorage.setItem(key, JSON.stringify(prelogin))
    return prelogin
}

// Fetch encrypted master key and session token.
async function fetchLogin(username, authKey) {
    const reply = await fetch("/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            user   : username,
            authKey: toBase64(authKey),
        }),
    })
    if (!reply.ok) {
        const error = Error("Login failed")
        error.status = reply.status
        throw error
    }

    const { wrappedMasterKey, token } = await reply.json()
    localStorage.setItem(`${username}.masterkey`, wrappedMasterKey)
    return [wrappedMasterKey, token]
}

// Generate **root key** (32 bytes) with PBKDF2-HMAC-SHA256.
// The same code must be used at signup and password change.
async function generateRootKey(password, prelogin) {
    const passwordKey = await crypto.subtle.importKey(
        'raw',
        encoder.encode(password.normalize('NFKC')),
        'PBKDF2',
        false,
        ['deriveBits'])

    const bits = await crypto.subtle.deriveBits({
        name      : 'PBKDF2',
        hash      : 'SHA-256',
        salt      : fromBase64(prelogin.salt),
        iterations: prelogin.kdf.iterations,
    }, passwordKey, 256)

    return new Uint8Array(bits)
}

// Generate **key-encryption-key** (CryptoKey) & **auth key** (bytes).
async function generateKekAndAuth(rootKey) {
    const hkdfKey = await crypto.subtle.importKey(
        'raw', rootKey, 'HKDF', false, ['deriveBits', 'deriveKey'])

    const params = info => ({
        name: 'HKDF',
        hash: 'SHA-256',
        salt: new Uint8Array(0),
        info: encoder.encode(info),
    })

    const kek = await crypto.subtle.deriveKey(
        params('kek'), hkdfKey,
        { name: 'AES-GCM', length: 256 },
        false, ['encrypt', 'decrypt'])

    const authKey = new Uint8Array(
        await crypto.subtle.deriveBits(params('auth'), hkdfKey, 256))

    return [kek, authKey]
}

// Input: base64( nonce (12 bytes) || ciphertext || tag )
async function decrypt(key, encrypted) {
    const bytes = fromBase64(encrypted)
    const iv    = bytes.slice(0, 12)
    const data  = bytes.slice(12)
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data)
    return new Uint8Array(plain)
}

async function attemptLogin(username, password, prelogin) {
    checkMinimumParams(prelogin)
    const rootKey = await generateRootKey(password, prelogin)
    const [kek, authKey] = await generateKekAndAuth(rootKey)
    const [wrappedMasterKey, sessionToken] = await fetchLogin(username, authKey)
    const masterKey = await decrypt(kek, wrappedMasterKey)
    return [masterKey, sessionToken]
}

// Logs in, returns master key and session token.
// A rejected login with cached prelogin data may mean the password was
// changed elsewhere, so refresh the parameters and retry once.
export async function login(username, password) {
    const prelogin = await fetchPrelogin(username)
    try {
        return await attemptLogin(username, password, prelogin)
    } catch (e) {
        if (e.status !== 401) { throw e }
        const fresh = await fetchPrelogin(username, { refresh: true })
        if (fresh.salt === prelogin.salt) { throw e }
        return await attemptLogin(username, password, fresh)
    }
}

// -> Ask user for **username** and **password**.
const [masterKey, sessionToken] = await login(username, password)
