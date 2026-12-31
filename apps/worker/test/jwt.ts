import { exportJWK, generateKeyPair, SignJWT } from "jose";

const issuer = "https://example.cloudflareaccess.com";
const audience = "test-audience";

export async function createTestKeys() {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = await exportJWK(publicKey);
  jwk.kid = "test-key";
  jwk.alg = "RS256";
  jwk.use = "sig";
  return { privateKey, jwks: { keys: [jwk] } };
}

export async function signAccessJwt(
  privateKey: CryptoKey,
  claims: {
    email?: string;
    aud?: string;
    iss?: string;
    exp?: number;
  } = {},
) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ email: claims.email ?? "owner@example.test" })
    .setProtectedHeader({ alg: "RS256", kid: "test-key" })
    .setIssuer(claims.iss ?? issuer)
    .setAudience(claims.aud ?? audience)
    .setIssuedAt(now)
    .setExpirationTime(claims.exp ?? now + 3600)
    .sign(privateKey);
}
