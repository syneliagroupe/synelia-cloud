/**
 * Multi-socle — ce qu'un écran montre selon le socle de l'Espace, et ce que le
 * super admin règle. Les deux Espaces viennent du backend : `bun run test:e2e`
 * en pose un par socle (`tools/e2e/graine.py`, socles imités). Sur un backend
 * sans Espace Proxmox, tout le fichier se déclare non exécuté.
 *
 * Aucun de ces tests ne dit qu'un vrai Proxmox VE obéit : ils vérifient que
 * l'interface suit `espace.capacites`, pas que le pilote tient ses promesses.
 */
import type { Locator, Page } from 'playwright/test'
import { attendreTravail, champParLabel, expect, test } from './fixtures'

interface Espace {
  id: string
  code: string
  backendId?: string
  backendType?: string
  capacites?: string[]
}

let pve: Espace
let os: Espace

test.beforeAll(async ({ api }) => {
  // Le backend simulé répond avant que sa graine ait fini de poser l'Espace Proxmox, et la
  // graine se connecte avec le même compte, ce qui révoque la session du worker : on
  // attend l'Espace, en se reconnectant au besoin.
  let donnees: Espace[] = []
  for (let i = 0; i < 15; i++) {
    donnees = await api
      .get<{ donnees: Espace[] }>('/espaces?parPage=200')
      .then((r) => r.donnees)
      .catch(async () => {
        await api.connecter(process.env.SYNELIA_TEST_EMAIL!, process.env.SYNELIA_TEST_MDP!)
        return []
      })
    if (donnees.some((e) => e.backendType === 'proxmox')) break
    await new Promise((r) => setTimeout(r, 2000))
  }
  const p = donnees.find((e) => e.backendType === 'proxmox')
  const o = donnees.find((e) => e.backendType === 'openstack')
  test.skip(!p || !o, 'il faut un Espace Proxmox VE et un Espace OpenStack sur ce backend')
  pve = p!
  os = o!
})

test('la fiche d’un Espace nomme son socle et ce qu’il ne propose pas', async ({ pageConnectee: page }) => {
  await page.goto(`/app/espaces/${pve.id}`)
  await expect(page.getByText('Proxmox VE').first()).toBeVisible()
  await expect(page.getByText('Non proposé : Volumes indépendants d’une machine')).toBeVisible()
  // Ce que l'API déclare présent n'est pas annoncé absent.
  await expect(page.getByText('Non proposé : Kubernetes managé')).toHaveCount(0)

  await page.goto(`/app/espaces/${os.id}`)
  await expect(page.getByText('OpenStack').first()).toBeVisible()
  await expect(page.getByText('Non proposé : Volumes indépendants d’une machine')).toHaveCount(0)
})

test('une fonction absente du socle est désactivée, pas masquée', async ({ pageConnectee: page }) => {
  // L'attendu vient de ce que l'API déclare pour l'Espace, pas d'une idée fixe du socle :
  // un Proxmox avec pont public distribue des IP, un Proxmox sans n'en distribue pas.
  for (const espace of [pve, os]) {
    await page.goto(`/app/reseau?espace=${espace.id}`)
    await page.getByRole('tab', { name: 'IP publiques' }).click()
    await expectInerte(page.getByRole('button', { name: 'Commander une IP' }), !porte(espace, 'ip_dediee'))

    await page.goto(`/app/stockage?espace=${espace.id}`)
    await expect(page.locator('header').getByRole('link', { name: espace.code })).toBeVisible()
    await expectInerte(
      page.getByRole('button', { name: 'Créer un volume' }).first(),
      !porte(espace, 'volume_detache'),
    )
  }
  // Les deux socles de ce jeu se distinguent au moins là-dessus.
  expect(porte(pve, 'volume_detache')).toBe(false)
  expect(porte(os, 'volume_detache')).toBe(true)
})

const porte = (e: Espace, capacite: string) => e.capacites?.includes(capacite) ?? true

/** `GatedAction` rend l'action visible mais inerte (`aria-disabled`), jamais absente. */
async function expectInerte(bouton: Locator, inerte: boolean) {
  await expect(bouton).toBeVisible()
  if (inerte) await expect(bouton).toHaveAttribute('aria-disabled', 'true')
  else await expect(bouton).not.toHaveAttribute('aria-disabled', 'true')
}

/** Le bouton d'en-tête reste inerte tant que l'Espace et les permissions ne sont pas chargés. */
async function ouvrirAssistantLb(page: Page, espace: Espace) {
  await page.goto(`/app/reseau/lb?espace=${espace.id}`)
  await expect(page.locator('header').getByRole('link', { name: espace.code })).toBeVisible()
  const creer = page.getByRole('button', { name: 'Créer un load balancer' }).first()
  await expect(creer).not.toHaveAttribute('aria-disabled', 'true')
  await creer.click()
}

test('load balancer : exposition publique et algorithmes suivent le socle', async ({ pageConnectee: page }) => {
  await ouvrirAssistantLb(page, pve)
  const publicPve = page.getByRole('button', { name: /^Public/ })
  await (porte(pve, 'ip_dediee') ? expect(publicPve).toBeEnabled() : expect(publicPve).toBeDisabled())
  // Jusqu'à l'étape « Pool de backends », où se choisit l'algorithme.
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Continuer' }).click()
  const algo = champParLabel(page, 'Algorithme')
  await expect(algo.locator('option[value="round_robin"]')).toBeEnabled()
  await expect(algo.locator('option[value="least_conn"]')).toBeDisabled()
  await expect(algo.locator('option[value="source_hash"]')).toBeDisabled()

  await ouvrirAssistantLb(page, os)
  await expect(page.getByRole('button', { name: /^Public/ })).toBeEnabled()
})

test('créer un Espace en choisissant son socle', async ({ pageConnectee: page, api, prefixe }) => {
  test.setTimeout(5 * 60_000)
  const chiffres = prefixe.replace(/\D/g, '')
  const code = `EC-S${chiffres.slice(0, 3)}-${chiffres.slice(4, 6)}`

  await page.goto('/app/espaces/new')
  await page.getByRole('button', { name: 'Continuer' }).click()

  // Étape « Site et socle » : le site du socle Proxmox, puis sa carte.
  await page.getByRole('button', { name: /VITIB/ }).click()
  const carte = page.getByRole('button', { name: /^Proxmox VE/ })
  await carte.click()
  await expect(carte).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Continuer' }).click()

  await champParLabel(page, 'Code de l’espace').fill(code)
  await champParLabel(page, 'Plage CIDR').fill('10.92.0.0/24')
  await page.getByRole('button', { name: 'Continuer' }).click()
  await page.getByRole('button', { name: 'Continuer' }).click()
  await page.getByLabel(/conditions générales/).check()
  await page.getByRole('button', { name: 'Payer maintenant (carte / mobile money)' }).click()
  await page.getByRole('button', { name: 'Créer l’Espace Cloud' }).click()
  await page.waitForURL((u) => u.pathname.startsWith('/app/espaces'), { timeout: 15_000 })

  await expect
    .poll(
      async () =>
        (await api.get<{ donnees: Espace[] }>('/espaces?parPage=200')).donnees.find((e) => e.code === code)
          ?.backendType,
      { timeout: 60_000 },
    )
    .toBe('proxmox')
})

test('super admin : une plage d’adresses publiques s’ajoute puis se retire', async ({ pageConnectee: page, api }) => {
  const cidr = '198.51.100.0/28' // TEST-NET-2, jamais routée
  await page.goto('/admin/capacite')
  await page.getByRole('tab', { name: 'Adresses publiques' }).click()
  await champParLabel(page, 'Socle').selectOption(os.backendId!)

  await page.getByRole('button', { name: 'Ajouter une plage' }).click()
  await champParLabel(page, 'Plage (CIDR)').fill(cidr)
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click()

  const ligne = page.getByRole('row').filter({ hasText: cidr })
  await expect(ligne).toBeVisible({ timeout: 15_000 })
  // La passerelle n'est pas attribuable : 16 − réseau − diffusion − passerelle.
  await expect(ligne.getByRole('cell').nth(1)).toHaveText('13')

  await ligne.getByRole('button', { name: 'Retirer' }).click()
  await page.getByRole('dialog').getByRole('textbox').fill(cidr)
  await page.getByRole('dialog').getByRole('button', { name: 'Retirer' }).click()
  await expect(ligne).toHaveCount(0, { timeout: 15_000 })

  const restantes = await api.get<Array<{ cidr: string }>>(`/admin/backends/${os.backendId}/plages-ip`)
  expect(restantes.some((p) => p.cidr === cidr)).toBe(false)
})

test.afterAll(async ({ api, prefixe }) => {
  const chiffres = prefixe.replace(/\D/g, '')
  const code = `EC-S${chiffres.slice(0, 3)}-${chiffres.slice(4, 6)}`
  const { donnees } = await api.get<{ donnees: Espace[] }>('/espaces?parPage=200')
  const reste = donnees.find((e) => e.code === code)
  if (!reste) return
  const del = await api.del(`/espaces/${reste.id}`, reste.code)
  const travail = del.corps as { id?: string } | undefined
  if (travail?.id) await attendreTravail(api, travail.id, { echeanceS: 180 }).catch(() => {})
})
