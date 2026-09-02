#!/usr/bin/env node
// One-off script: Add a URL-prefix property to Google Search Console
// Usage: node add-url-property.mjs https://clientpilot-app.netlify.app/

import { google } from 'googleapis'
import dotenv from 'dotenv'
dotenv.config()

const siteUrl = process.argv[2]
if (!siteUrl) {
  console.error('Usage: node add-url-property.mjs <url>')
  console.error('Example: node add-url-property.mjs https://clientpilot-app.netlify.app/')
  process.exit(1)
}

const oauth2 = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET
)
oauth2.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN })

const sc = google.webmasters({ version: 'v3', auth: oauth2 })

try {
  // Add URL-prefix property to Search Console
  await sc.sites.add({ siteUrl })
  console.log(`Added to GSC: ${siteUrl}`)

  // List all sites to confirm
  const res = await sc.sites.list()
  const match = res.data.siteEntry?.find(s => s.siteUrl === siteUrl)
  if (match) {
    console.log(`Status: ${match.permissionLevel}`)
  } else {
    console.log('Site added but not yet visible in listing (may take a moment)')
  }
} catch (err) {
  if (err.code === 403) {
    console.error('Already exists or insufficient permissions:', err.message)
  } else {
    console.error('Error:', err.message)
  }
}
