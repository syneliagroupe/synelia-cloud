import { expect, test } from 'bun:test'
import { Glob } from 'bun'

// Un écran client interroge `espace.capacites`, jamais le type du socle : sinon
// chaque nouveau socle demande de repasser sur tous les écrans. L'espace super
// admin, qui administre les socles eux-mêmes, n'est pas concerné.
test('aucun écran client ne compare le type de socle', async () => {
  const motif = /[!=]==\s*['"](openstack|proxmox|cloudstack|vsphere|hyperv)['"]/
  const fautifs: string[] = []
  for (const dossier of ['src/app/app', 'src/components/app']) {
    for await (const f of new Glob('**/*.tsx').scan(dossier)) {
      if (motif.test(await Bun.file(`${dossier}/${f}`).text())) fautifs.push(`${dossier}/${f}`)
    }
  }
  expect(fautifs).toEqual([])
})
