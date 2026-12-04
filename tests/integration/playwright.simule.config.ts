/**
 * Tests de bout en bout sans laboratoire : le vrai backend (dépôt frère
 * `../synelia-cloud-backend`), amont entièrement simulé, base SQLite neuve à
 * chaque lancement — voir `tools/e2e/api.sh` côté backend. Mêmes specs que le
 * projet `api`, sans secret ni VPN : `bun run test:e2e`.
 */
import { resolve } from 'node:path'
import { defineConfig } from 'playwright/test'
import base from './playwright.config'

const API = 'http://127.0.0.1:4000/v1'
// Les workers héritent de `process.env` : fixtures et specs lisent ces trois-là.
process.env.NEXT_PUBLIC_API_URL = API
process.env.SYNELIA_TEST_EMAIL ??= 'admin@synelia.cloud' // compte d'amorçage, public
process.env.SYNELIA_TEST_MDP ??= 'Synelia!2026'

// Les `webServer` tournent depuis ce dossier, pas depuis la racine du dépôt.
const BACKEND = process.env.SYNELIA_BACKEND ?? resolve(__dirname, '../../../synelia-cloud-backend')
const RACINE = resolve(__dirname, '../..')

export default defineConfig({
  ...base,
  projects: [
    {
      name: 'simule',
      use: { baseURL: 'http://127.0.0.1:3113' },
      testMatch: ['*.spec.ts'],
      testIgnore: ['maquette-isolee.spec.ts'],
    },
  ],
  webServer: [
    {
      command: `${BACKEND}/tools/e2e/api.sh`,
      url: `${API}/docs`,
      timeout: 60_000,
      reuseExistingServer: false,
    },
    {
      // Le mode est figé à la construction : une variable d'environnement l'emporte sur `.env.local`.
      command: 'bun run build && bun run start -p 3113',
      cwd: RACINE,
      env: { NEXT_PUBLIC_API_URL: API },
      url: 'http://127.0.0.1:3113/login',
      timeout: 240_000,
      reuseExistingServer: false,
    },
  ],
})
