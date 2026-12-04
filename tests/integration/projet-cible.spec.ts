/**
 * Hébergement d'un projet — le client choisit entre le Kubernetes partagé, l'hôte Docker
 * partagé et une machine Docker dédiée. Le choix part dans `ProjetCreation.cible` et ne se
 * change plus. Une cible que la zone applicative n'annonce pas (`ciblesDisponibles`) est
 * désactivée : sur un backend où l'hôte partagé n'est pas offert, le test se déclare non exécuté.
 */
import { champParLabel, expect, test } from './fixtures'

test('un projet créé sur l’hôte Docker partagé porte la cible choisie', async ({ pageConnectee: page, api, prefixe }) => {
  const zone = await api.get<{ ciblesDisponibles?: string[] }>('/zone-applicative')
  test.skip(
    zone.ciblesDisponibles?.includes('vm_partagee') === false,
    'l’hôte Docker partagé n’est pas proposé sur ce backend',
  )
  const nom = `${prefixe}partage`

  await page.goto('/app/applications/nouveau')
  await champParLabel(page, 'Nom du projet').fill(nom)
  await page.getByRole('button', { name: 'Continuer' }).click()

  const carte = page.getByRole('button', { name: /^Hôte Docker partagé/ })
  await carte.click()
  await expect(carte).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Continuer' }).click()

  await page.getByLabel('Je confirme la création de ce projet').check()
  await page.getByRole('button', { name: 'Créer le projet' }).click()
  await page.waitForURL((u) => u.pathname.startsWith('/app/applications/projets'), { timeout: 15_000 })

  await expect
    .poll(
      async () =>
        (await api.get<{ donnees: Array<{ nom: string; cible?: string }> }>('/projets?parPage=200')).donnees.find(
          (p) => p.nom === nom,
        )?.cible,
      { timeout: 30_000 },
    )
    .toBe('vm_partagee')

  // La fiche du projet dit où il tourne.
  const { donnees } = await api.get<{ donnees: Array<{ id: string; nom: string }> }>('/projets?parPage=200')
  await page.goto(`/app/applications/projets/${donnees.find((p) => p.nom === nom)!.id}`)
  await expect(page.getByText('Hôte Docker partagé')).toBeVisible({ timeout: 15_000 })
})

test.afterAll(async ({ api, prefixe }) => {
  const nom = `${prefixe}partage`
  const { donnees } = await api.get<{ donnees: Array<{ id: string; nom: string }> }>('/projets?parPage=200')
  const reste = donnees.find((p) => p.nom === nom)
  if (reste) await api.del(`/projets/${reste.id}`, reste.nom)
})
