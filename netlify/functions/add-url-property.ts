import '../lib/env.js'
import { google } from 'googleapis'
import { loadRefreshToken } from '../lib/token-store.js'

// Internal-only: uses the site owner's stored Google refresh token to add/verify
// GSC properties, so it must not be reachable without the shared secret.
const INTERNAL_SECRET = process.env.INTERNAL_FUNCTION_SECRET

// One-off endpoint: Add a URL-prefix property to Google Search Console
// POST /api/add-url-property { "url": "https://clientpilot-app.netlify.app/" }
// Header: x-internal-secret: <INTERNAL_FUNCTION_SECRET>
export default async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 })
  }

  const secret = req.headers.get('x-internal-secret')
  if (!INTERNAL_SECRET || secret !== INTERNAL_SECRET) {
    return new Response('Forbidden', { status: 403 })
  }

  try {
    const { url, verify } = await req.json() as { url: string; verify?: boolean }
    if (!url || !url.startsWith('https://')) {
      return Response.json({ error: 'url must start with https://' }, { status: 400 })
    }

    const oauth2 = new google.auth.OAuth2(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET
    )
    const refreshToken = await loadRefreshToken() ?? process.env.GOOGLE_REFRESH_TOKEN
    if (!refreshToken) {
      return Response.json({ error: 'No Google refresh token. Connect in Settings first.' }, { status: 401 })
    }
    oauth2.setCredentials({ refresh_token: refreshToken })

    const sc = google.webmasters({ version: 'v3', auth: oauth2 })
    await sc.sites.add({ siteUrl: url }).catch(() => {}) // Idempotent — ignore if already added

    // Get META verification token
    const sv = google.siteVerification({ version: 'v1', auth: oauth2 })
    const tokenRes = await sv.webResource.getToken({
      requestBody: {
        site: { type: 'SITE', identifier: url },
        verificationMethod: 'META'
      }
    })
    const metaTag = tokenRes.data.token

    // Attempt verification if requested
    let verified = false
    let verifyError = ''
    if (verify) {
      try {
        await sv.webResource.insert({
          verificationMethod: 'META',
          requestBody: {
            site: { type: 'SITE', identifier: url }
          }
        })
        verified = true
      } catch (e: unknown) {
        verifyError = e instanceof Error ? e.message : 'Verification failed'
      }
    }

    // Check current status
    const res = await sc.sites.list()
    const match = res.data.siteEntry?.find(s => s.siteUrl === url)

    return Response.json({
      success: true,
      siteUrl: url,
      permissionLevel: match?.permissionLevel || 'added',
      metaTag,
      verified,
      verifyError: verifyError || undefined
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return Response.json({ error: message }, { status: 500 })
  }
}
