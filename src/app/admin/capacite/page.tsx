'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { cn, seededSeries, trendSeries } from '@/lib/utils'
import { MAINTENANT, dateCourte, money, num, pct, toHumain } from '@/lib/format'
import {
  BACKENDS,
  ESPACES,
  MARGE_BACKENDS,
  ORGANISATIONS,
  PLACEMENTS,
  PLAGES_IP,
  SYNTHESE_PLATEFORME,
  VMS,
} from '@/lib/mock'
import {
  BACKEND_LABEL,
  CAPACITE_LIBELLE,
  SITES,
  SITE_COURT,
  type Backend,
  type CapaciteSocle,
  type Organisation,
  type Placement,
  type PlageIp,
} from '@/lib/types'
import { Badge, MicroLabel } from '@/components/ui/badge'
import { Button, ButtonLink } from '@/components/ui/button'
import { GatedAction, Tabs } from '@/components/ui/display'
import { Field, Input, Select, Switch } from '@/components/ui/field'
import { Card, CardHeader, Callout, KeyValueList, PageHeader } from '@/components/composition/card'
import { EmptyState } from '@/components/composition/states'
import { QuotaBar, StatTile, HistoriqueSimule } from '@/components/composition/metrics'
import { BackendGauge, AvertissementMigration } from '@/components/business/infra'
import { useApp } from '@/components/app/contexte'
import { useCollection } from '@/components/app/atelier'
import { BoutonAction, BoutonFormulaire, useOperation } from '@/components/app/actions'
import { creerRessource, estActif, modifierRessource, requete, supprimerRessource } from '@/lib/api/client'
import { useLectureDegradable } from '@/lib/api/degradable'

const ONGLETS = [
  { id: 'socles', label: 'Socles et capacité' },
  { id: 'placement', label: 'Placement par espace' },
  { id: 'adresses', label: 'Adresses publiques' },
  { id: 'projection', label: 'Projection de saturation' },
  { id: 'marge', label: 'Marge par socle' },
]

export default function Capacite() {
  const { autorise, refus, pousser } = useApp()
  const executer = useOperation()
  const socles = useCollection<Backend>('backends', BACKENDS)
  // `BACKENDS` est la graine de maquette ; en mode API, les socles réels
  // viennent de `socles.items` (cf. la même dérive déjà corrigée sur
  // /admin/sites — un socle fabriqué (GBM) ne doit plus apparaître ici).
  const BACKENDS_LUS = estActif() ? socles.items : BACKENDS
  const placements = useCollection<Placement>('placements', PLACEMENTS)
  // En mode API, les espaces viennent du backend : le sélecteur local
  // filtrerait sur des identifiants inconnus de l’API.
  const espacesDistants = useCollection('espaces', ESPACES)
  const vmsDistantes = useCollection<{ id: string; espaceId: string; site: string }>('vms', VMS)
  const VMS_LUES = estActif() ? vmsDistantes.items : VMS
  const ESPACES_LUS = estActif() ? espacesDistants.items : ESPACES
  // `GET /admin/capacite` ne sert que son `424` : les chiffres restent
  // locaux, mais une projection indisponible se dit au lieu de se taire.
  const { degrade } = useLectureDegradable('/admin/capacite')
  const [onglet, setOnglet] = useState('socles')
  const [espaceId, setEspaceId] = useState(ESPACES_LUS[0]?.id ?? '')
  const [socleChoisi, setSocleChoisi] = useState('')
  const organisations = useCollection<Organisation>('organisations', ORGANISATIONS)

  const espace = ESPACES_LUS.find((e) => e.id === espaceId)
  const placementsEspace = placements.items.filter((p) => p.espaceId === espaceId)

  const socleActuel = placementsEspace[0]?.backendId ?? espace?.backendId ?? ''
  const socleVise = socleChoisi || socleActuel
  const machinesEspace = VMS_LUES.filter((v) => v.espaceId === espaceId).length

  /** Un espace, un socle : le placement est une seule ligne à 100 %. */
  const placer = (backendId: string) => {
    placements.supprimer(placementsEspace.map((p) => p.id))
    placements.creer([{ id: placements.identifiant('pl'), espaceId, backendId, percent: 100 }], 'fin')
  }

  const tester = (b: Backend) => {
    if (!estActif()) {
      pousser({ ton: 'info', titre: `Test de ${b.code}`, detail: 'Démonstration : aucun socle réel à joindre en mode maquette.' })
      return
    }
    requete<{ ok: boolean; message?: string; version?: string }>(
      `/admin/backends/${encodeURIComponent(b.id)}/test`,
      { methode: 'POST', corps: {} },
    ).then(
      (r) =>
        pousser({
          ton: r.ok ? 'ok' : 'err',
          titre: r.ok ? `${b.code} répond` : `${b.code} ne répond pas`,
          detail: r.message ?? r.version,
        }),
      (e: Error) => pousser({ ton: 'err', titre: `${b.code} ne répond pas`, detail: e.message }),
    )
  }
  const satures = socles.items.filter((b) => (b.saturation?.j30 ?? 0) > 85)
  const enSortie = socles.items.filter((b) => b.enSortie?.actif)

  // API : les totaux viennent des socles réels, pas des agrégats de la maquette.
  const synthese = estActif()
    ? {
        vcpuTotal: BACKENDS_LUS.reduce((a, b) => a + b.capacite.vcpu, 0),
        vcpuUtilise: Math.round(
          BACKENDS_LUS.reduce((a, b) => a + (b.capacite.vcpu * b.usage.vcpuPct) / 100, 0),
        ),
        ramTotalGo: BACKENDS_LUS.reduce((a, b) => a + b.capacite.ramGo, 0),
        stockageTotalTo: BACKENDS_LUS.reduce((a, b) => a + b.capacite.stockageTo, 0),
      }
    : SYNTHESE_PLATEFORME
  const vcpuPct =
    synthese.vcpuTotal > 0 ? Math.round((synthese.vcpuUtilise / synthese.vcpuTotal) * 100) : 0
  const onglets = estActif() ? ONGLETS.filter((o) => o.id !== 'marge') : ONGLETS
  const margeMoyenne =
    Math.round(
      (MARGE_BACKENDS.reduce((a, m) => a + m.marge, 0) / MARGE_BACKENDS.length) * 10,
    ) / 10

  return (
    <div className="space-y-5">
      <PageHeader
        fil={[{ label: 'Espace super admin', href: '/admin' }, { label: 'Capacité & backends' }]}
        titre="Capacité & backends"
        sousTitre="Un Espace Cloud vit sur un seul socle, choisi parmi ceux ouverts à son organisation. Le client voit ce socle et ce qu’il propose ou non."
        actions={
          <BoutonFormulaire
            libelle="Déclarer un socle"
            size="md"
            variant="primary"
            icone={<Plus size={14} />}
            action="capacity.manage"
            titre="Déclarer un socle d’hypervision"
            description="Un socle déclaré est fermé à toutes les organisations tant qu’il n’est pas affecté. Son isolation et ses fonctions viennent du pilote, elles ne se saisissent pas."
            champs={[
              { id: 'code', label: 'Code', placeholder: 'OS-ABJ-02', obligatoire: true },
              {
                id: 'type',
                label: 'Type',
                type: 'select',
                options: [
                  { value: 'openstack', label: 'OpenStack' },
                  { value: 'proxmox', label: 'Proxmox VE' },
                ],
              },
              {
                id: 'site',
                label: 'Site',
                type: 'select',
                demi: true,
                options: [
                  { value: 'ABJ', label: 'Abidjan' },
                  ...SITES.filter((s) => s === 'GBM').map((s) => ({ value: s, label: 'Grand-Bassam' })),
                ],
              },
              { id: 'url', label: 'URL de l’API', placeholder: 'https://pve-abj-01.interne:8006', obligatoire: true },
              {
                id: 'jetonId',
                label: 'Identifiant du jeton',
                hint: 'Jeton d’API sur Proxmox, application credential sur OpenStack.',
                obligatoire: true,
                demi: true,
              },
              {
                id: 'jetonSecret',
                label: 'Secret',
                type: 'mot_de_passe',
                hint: 'Chiffré à l’écriture, jamais réaffiché.',
                obligatoire: true,
                demi: true,
              },
              { id: 'noeud', label: 'Nœud', hint: 'Proxmox seulement.', demi: true },
              { id: 'stockage', label: 'Stockage des disques', hint: 'Proxmox seulement.', demi: true },
              {
                id: 'stockageSauvegarde',
                label: 'Stockage de sauvegarde',
                hint: 'Proxmox : stockage PBS où écrit vzdump. Vide, une sauvegarde reste sur le disque de l’hôte et la règle 3-2-1 n’est pas tenue.',
              },
              {
                id: 'pontPublic',
                label: 'Pont public',
                hint: 'Proxmox : pont relié à l’uplink des plages publiques. Vide, le socle ne distribue aucune IP publique.',
              },
            ]}
            valeursDepart={{ type: 'openstack', site: 'ABJ' }}
            libelleValider="Déclarer"
            operation={(v) => {
              const idSocle = socles.identifiant('bk')
              // Seuls les champs renseignés partent : un champ vide n'est pas une valeur.
              const connexion = Object.fromEntries(
                ['url', 'jetonId', 'noeud', 'stockage', 'stockageSauvegarde', 'pontPublic']
                  .map((c) => [c, String(v[c] ?? '').trim()])
                  .filter(([, valeur]) => valeur),
              ) as NonNullable<Backend['connexion']>
              return {
                titre: `Socle ${v.code} déclaré`,
                detail: 'Il reste fermé à toutes les organisations jusqu’à son affectation.',
                appel: () =>
                  creerRessource('/admin/backends', {
                    code: v.code,
                    type: v.type,
                    site: v.site,
                    connexion: { ...connexion, jetonSecret: v.jetonSecret },
                  }),
                effet: () =>
                  socles.creer({
                    id: idSocle,
                    code: String(v.code),
                    type: v.type as Backend['type'],
                    site: v.site as Backend['site'],
                    statut: 'degrade',
                    capacite: { vcpu: 0, ramGo: 0, stockageTo: 0 },
                    usage: { vcpuPct: 0, ramPct: 0, stockagePct: 0 },
                    hosts: 0,
                    souverain: true,
                    connexion: { ...connexion, definiLe: MAINTENANT },
                    affectation: { mode: 'choisies', orgIds: [] },
                  }),
                job: {
                  type: 'backend.declare',
                  label: `Raccordement du socle ${v.code}`,
                  etapes: [
                    'Vérifier l’accès à l’API du socle',
                    'Inventorier les hôtes',
                    'Déclarer les sondes de supervision',
                  ],
                },
                effetFinal: () =>
                  estActif() ? socles.recharger() : socles.modifier(idSocle, { statut: 'en_ligne' }),
              }
            }}
          />
        }
        meta={
          <>
            <Badge tone="neutral" size="sm">
              {BACKENDS_LUS.length} socle{BACKENDS_LUS.length > 1 ? 's' : ''}
            </Badge>
            <Badge tone="neutral" size="sm">
              {num(synthese.vcpuTotal)} vCPU installés
            </Badge>
            {!estActif() && (
              <Badge tone={margeMoyenne > 40 ? 'ok' : 'warn'} size="sm">
                Marge moyenne {pct(margeMoyenne, 1)}
              </Badge>
            )}
          </>
        }
      />

      {degrade && (
        <Callout
          ton="warn"
          titre={`Projection de capacité indisponible${degrade.integration ? ` — ${degrade.integration}` : ''}`}
        >
          L’intégration amont ne répond pas
          {degrade.dateDonnees ? ` (données du ${degrade.dateDonnees})` : ''} : les projections
          ci-dessous sont les dernières connues. Le plan d’extension reste à valider contre
          l’état réel des socles.
        </Callout>
      )}

      {satures.length > 0 && (
        <Callout ton="warn" titre={`${satures.length} socle dépassera 85 % de saturation sous 30 jours`}>
          {satures
            .map((b) => `${b.code} (${pct(b.saturation!.j30)} projeté à 30 jours)`)
            .join(' · ')}
          . Deux leviers : rééquilibrer le placement des espaces vers un socle moins chargé, ou ajouter
          des hôtes. Le rééquilibrage est immédiat pour les nouvelles créations, progressif pour
          l’existant — machine par machine, à froid ou à chaud selon le socle.
        </Callout>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatTile
          libelle="Processeur alloué"
          valeur={pct(vcpuPct)}
          ton={vcpuPct > 80 ? 'warn' : 'violet'}
          detail={`${num(synthese.vcpuUtilise)} / ${num(synthese.vcpuTotal)} vCPU`}
          serie={trendSeries('cap-vcpu', 30, vcpuPct - 11, vcpuPct)}
        />
        <StatTile
          libelle="Mémoire installée"
          valeur={
            synthese.ramTotalGo >= 1024
              ? `${num(Math.round(synthese.ramTotalGo / 1024))} Tio`
              : `${num(synthese.ramTotalGo)} Go`
          }
          detail={synthese.ramTotalGo >= 1024 ? `${num(synthese.ramTotalGo)} Go` : undefined}
        />
        <StatTile
          libelle="Stockage installé"
          valeur={toHumain(synthese.stockageTotalTo)}
        />
        <StatTile
          libelle="Socles en tension"
          valeur={satures.length}
          ton={satures.length > 0 ? 'warn' : 'ok'}
        />
        <StatTile
          libelle="Socles en sortie"
          valeur={enSortie.length}
          ton={enSortie.length > 0 ? 'info' : 'ok'}
          detail="Trajectoire assumée et publiée"
        />
      </div>

      <Tabs tabs={onglets} active={onglet} onChange={setOnglet} />

      {onglet === 'socles' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {BACKENDS_LUS.map((b) => (
              <BackendGauge key={b.id} backend={b} />
            ))}
          </div>

          <Card padding={false}>
            <div className="border-b border-g-100 px-4 py-3.5">
              <CardHeader
                titre="Capacité détaillée"
                sousTitre="Un socle en maintenance est retiré du pool de placement pour les nouvelles créations, sans que ses charges existantes soient touchées."
                className="mb-0"
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-max border-collapse">
                <thead>
                  <tr className="border-b border-g-300 bg-g-050">
                    {['Socle', 'Technologie', 'Site', 'Hôtes', 'Processeur', 'Mémoire', 'Stockage', 'Souverain', 'État', ''].map(
                      (h) => (
                        <th key={h} className="type-micro px-3 py-2 text-left font-semibold text-g-500">
                          {h}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {BACKENDS_LUS.map((b) => (
                    <tr key={b.id} className="border-b border-g-100 last:border-0">
                      <td className="px-3 py-2.5">
                        <span className="block font-mono text-[12px] font-semibold text-ink">
                          {b.code}
                        </span>
                        {b.enSortie?.actif && (
                          <span className="mt-0.5 block text-[11px] text-warn">
                            Sortie vers {b.enSortie.cibleMigration}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-[12px] text-g-700">
                        {BACKEND_LABEL[b.type]}
                      </td>
                      <td className="px-3 py-2.5 text-[12px] text-g-700">{SITE_COURT[b.site]}</td>
                      <td className="tnum px-3 py-2.5 text-[12px] text-g-700">{b.hosts}</td>
                      <td className="w-40 px-3 py-2.5">
                        <QuotaBar
                          utilise={Math.round((b.capacite.vcpu * b.usage.vcpuPct) / 100)}
                          total={b.capacite.vcpu}
                          compact
                          seuil={85}
                          formateur={(v) => num(v)}
                        />
                      </td>
                      <td className="w-40 px-3 py-2.5">
                        <QuotaBar
                          utilise={Math.round((b.capacite.ramGo * b.usage.ramPct) / 100)}
                          total={b.capacite.ramGo}
                          compact
                          seuil={85}
                          formateur={(v) => num(v)}
                        />
                      </td>
                      <td className="w-40 px-3 py-2.5">
                        <QuotaBar
                          utilise={(b.capacite.stockageTo * b.usage.stockagePct) / 100}
                          total={b.capacite.stockageTo}
                          compact
                          seuil={85}
                          formateur={toHumain}
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge tone={b.souverain ? 'ok' : 'warn'} size="sm">
                          {b.souverain ? 'Libre' : 'Propriétaire'}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge
                          tone={
                            b.statut === 'en_ligne'
                              ? 'ok'
                              : b.statut === 'maintenance'
                                ? 'info'
                                : 'warn'
                          }
                          dot
                          size="sm"
                        >
                          {b.statut === 'en_ligne'
                            ? 'En ligne'
                            : b.statut === 'maintenance'
                              ? 'Maintenance'
                              : 'Dégradé'}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <span className="flex items-center justify-end gap-1.5">
                          <BoutonAction
                            libelle="Détail"
                            variant="ghost"
                            operation={{
                              ton: 'info',
                              titre: `${b.code} · ${BACKEND_LABEL[b.type]}`,
                              detail: `${b.hosts} hôte${b.hosts > 1 ? 's' : ''} · ${b.capacite.vcpu} vCPU · ${num(b.capacite.ramGo)} Go · saturation projetée à 30 jours ${b.saturation?.j30 ?? 0} %`,
                            }}
                          />
                          <BoutonAction
                            libelle={b.statut === 'maintenance' ? 'Remettre en ligne' : 'Drainer'}
                            variant="ghost"
                            confirmation={
                              b.statut === 'maintenance'
                                ? undefined
                                : {
                                    ressource: b.code,
                                    titre: `Drainer le socle ${b.code} ?`,
                                    pertes: [
                                      'Le socle est fermé aux nouveaux placements',
                                      'Ses machines sont migrées vers les autres socles du site : sans autre socle, elles restent sur place',
                                    ],
                                    libelleAction: 'Drainer le socle',
                                  }
                            }
                            operation={{
                              action: 'capacity.manage',
                              ton: b.statut === 'maintenance' ? 'ok' : 'warn',
                              titre:
                                b.statut === 'maintenance'
                                  ? `${b.code} remis en ligne`
                                  : `Drainage de ${b.code} lancé`,
                              detail:
                                b.statut === 'maintenance'
                                  ? 'Le socle accueille de nouveau des placements.'
                                  : 'Les machines du socle sont migrées à chaud vers les autres socles du site avant la maintenance.',
                              appel: () =>
                                modifierRessource('/admin/backends', b.id, {
                                  statut:
                                    b.statut === 'maintenance' ? 'en_ligne' : 'maintenance',
                                }),
                              job:
                                b.statut === 'maintenance'
                                  ? undefined
                                  : {
                                      type: 'backend.drain',
                                      label: `Drainage du socle ${b.code}`,
                                      etapes: [
                                        'Fermer le socle au placement',
                                        'Calculer le plan de migration',
                                        'Migrer les machines à chaud',
                                        'Vérifier qu’aucune charge ne reste',
                                      ],
                                    },
                              effet:
                                b.statut === 'maintenance'
                                  ? () => socles.modifier(b.id, { statut: 'en_ligne' })
                                  : undefined,
                              effetFinal: () => {
                                // En maquette, le drainage simulé bascule le
                                // socle à la fin ; en mode API, le
                                // rechargement rapporte l’état réel.
                                if (!estActif() && b.statut !== 'maintenance')
                                  socles.modifier(b.id, { statut: 'maintenance' })
                                socles.recharger()
                              },
                            }}
                          />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card padding={false}>
            <div className="border-b border-g-100 px-4 py-3.5">
              <CardHeader
                titre="Raccordement et ouverture"
                sousTitre="À qui chaque socle est ouvert, comment la plateforme s’y connecte, et ce qu’il propose. Un socle sans ligne de connexion utilise celle de la plateforme."
                className="mb-0"
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-max border-collapse">
                <thead>
                  <tr className="border-b border-g-300 bg-g-050">
                    {['Socle', 'Isolation', 'Connexion', 'Ouvert à', 'Fonctions', ''].map((h) => (
                      <th key={h} className="type-micro px-3 py-2 text-left font-semibold text-g-500">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {BACKENDS_LUS.map((b) => {
                    const coupees = b.capacitesDesactivees ?? []
                    const orgIds = b.affectation?.orgIds ?? []
                    return (
                      <tr key={b.id} className="border-b border-g-100 align-top last:border-0">
                        <td className="px-3 py-2.5">
                          <span className="block font-mono text-[12px] font-semibold text-ink">{b.code}</span>
                          <span className="block text-[11px] text-g-500">{BACKEND_LABEL[b.type]}</span>
                        </td>
                        <td className="px-3 py-2.5 text-[12px] text-g-700">
                          {b.isolation === 'dure' ? 'Dédiée' : b.isolation === 'applicative' ? 'Partagée' : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-[12px] text-g-700">
                          {b.connexion ? (
                            <>
                              <span className="block font-mono text-[11.5px]">{b.connexion.url}</span>
                              <span className="block text-[11px] text-g-500">
                                {b.connexion.definiLe
                                  ? `Secret déposé le ${dateCourte(b.connexion.definiLe)}, jamais réaffiché`
                                  : 'Secret non déposé'}
                              </span>
                              {b.type === 'proxmox' && !b.connexion.stockageSauvegarde && (
                                <span className="mt-0.5 block max-w-[280px] whitespace-normal text-[11px] text-warn">
                                  Sans stockage de sauvegarde, les sauvegardes restent sur l’hôte : la règle 3-2-1 n’est pas tenue.
                                </span>
                              )}
                              {b.type === 'proxmox' && !b.connexion.pontPublic && (
                                <span className="mt-0.5 block max-w-[280px] whitespace-normal text-[11px] text-g-500">
                                  Sans pont public, ce socle ne propose ni IP publique ni VPN.
                                </span>
                              )}
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          {!b.affectation ? (
                            <span className="text-[12px] text-g-500">—</span>
                          ) : b.affectation.mode === 'toutes' ? (
                            <Badge tone="ok" size="sm">
                              Toutes les organisations
                            </Badge>
                          ) : orgIds.length === 0 ? (
                            <Badge tone="warn" size="sm">
                              Fermé — aucune organisation
                            </Badge>
                          ) : (
                            <Badge tone="neutral" size="sm">
                              {orgIds.length} organisation{orgIds.length > 1 ? 's' : ''}
                            </Badge>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-[12px] text-g-700">
                          {b.capacites ? (
                            <>
                              {b.capacites.length - coupees.length} proposée
                              {b.capacites.length - coupees.length > 1 ? 's' : ''}
                              {coupees.length > 0 && (
                                <span className="block text-[11px] text-warn">
                                  {coupees.length} coupée{coupees.length > 1 ? 's' : ''} :{' '}
                                  {coupees.map((c) => CAPACITE_LIBELLE[c]).join(', ')}
                                </span>
                              )}
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <span className="flex items-center justify-end gap-1.5">
                            <GatedAction autorise={autorise('capacity.manage')} message={refus('capacity.manage')}>
                              <Button variant="ghost" size="sm" onClick={() => tester(b)}>
                                Tester
                              </Button>
                            </GatedAction>
                            <BoutonFormulaire
                              libelle="Affecter"
                              variant="ghost"
                              action="capacity.manage"
                              titre={`Ouvrir ${b.code}`}
                              description="Une organisation ne crée d’espace que sur un socle qui lui est ouvert. Retirer une organisation est refusé tant qu’elle garde un espace sur ce socle."
                              champs={[
                                {
                                  id: 'mode',
                                  label: 'Ouvert à',
                                  type: 'select',
                                  options: [
                                    { value: 'toutes', label: 'Toutes les organisations' },
                                    { value: 'choisies', label: 'Les organisations choisies ci-dessous' },
                                  ],
                                },
                                ...organisations.items.map((o) => ({
                                  id: `org:${o.id}`,
                                  label: o.nom,
                                  type: 'switch' as const,
                                  placeholder: 'Ouvert quand le mode est « choisies »',
                                  demi: true,
                                })),
                              ]}
                              valeursDepart={{
                                mode: b.affectation?.mode ?? 'choisies',
                                ...Object.fromEntries(organisations.items.map((o) => [`org:${o.id}`, orgIds.includes(o.id)])),
                              }}
                              libelleValider="Enregistrer"
                              operation={(v) => {
                                const affectation = {
                                  mode: v.mode as 'toutes' | 'choisies',
                                  orgIds: organisations.items.filter((o) => v[`org:${o.id}`]).map((o) => o.id),
                                }
                                return {
                                  titre: `Ouverture de ${b.code} enregistrée`,
                                  detail:
                                    affectation.mode === 'toutes'
                                      ? 'Ouvert à toutes les organisations.'
                                      : `${affectation.orgIds.length} organisation(s).`,
                                  appel: () =>
                                    requete(`/admin/backends/${encodeURIComponent(b.id)}/affectation`, {
                                      methode: 'PUT',
                                      corps: affectation,
                                    }),
                                  effet: () => socles.modifier(b.id, { affectation }),
                                  effetFinal: () => socles.recharger(),
                                }
                              }}
                            />
                            <GatedAction
                              autorise={Boolean(b.capacites?.length)}
                              message="Le pilote de ce socle n’a déclaré aucune fonction."
                            >
                              <BoutonFormulaire
                                libelle="Fonctions"
                                variant="ghost"
                                action="capacity.manage"
                                titre={`Fonctions proposées sur ${b.code}`}
                                description="Le pilote sait faire tout ce qui est listé. Coupez ce qui n’est pas installé sur ce socle — un OpenStack sans répartiteur de charge, par exemple : les clients le verront « non proposé »."
                                champs={(b.capacites ?? []).map((c) => ({
                                  id: c,
                                  label: CAPACITE_LIBELLE[c],
                                  type: 'switch' as const,
                                  placeholder: 'Proposée',
                                  demi: true,
                                }))}
                                valeursDepart={Object.fromEntries((b.capacites ?? []).map((c) => [c, !coupees.includes(c)]))}
                                libelleValider="Enregistrer"
                                operation={(v) => {
                                  const capacitesDesactivees = (b.capacites ?? []).filter((c) => !v[c]) as CapaciteSocle[]
                                  return {
                                    titre: `Fonctions de ${b.code} enregistrées`,
                                    detail: `${capacitesDesactivees.length} coupée(s).`,
                                    appel: () => modifierRessource('/admin/backends', b.id, { capacitesDesactivees }),
                                    effet: () => socles.modifier(b.id, { capacitesDesactivees }),
                                    effetFinal: () => socles.recharger(),
                                  }
                                }}
                              />
                            </GatedAction>
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {enSortie.length > 0 && (
            <Card>
              <CardHeader
                titre="Socles en trajectoire de sortie"
                sousTitre="Le calendrier de sortie est publié, y compris côté vitrine."
              />
              <AvertissementMigration
                lots={enSortie.length}
                machines={
                  VMS_LUES.filter((v) => enSortie.some((b) => b.code.startsWith(v.site))).length +
                  (estActif() ? 0 : 42)
                }
              />
              <div className="mt-4 space-y-2">
                {enSortie.map((b) => (
                  <div
                    key={b.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-g-300 px-3 py-2.5"
                  >
                    <span className="min-w-0">
                      <span className="block font-mono text-[13px] font-semibold text-ink">
                        {b.code} · {BACKEND_LABEL[b.type]}
                      </span>
                      <span className="block text-[11px] text-g-700">
                        Cible de migration : {b.enSortie!.cibleMigration}
                      </span>
                    </span>
                    <ButtonLink size="sm" variant="secondary" href="/admin/migration">
                      Plan de migration
                    </ButtonLink>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {onglet === 'adresses' && <PlagesIp socles={BACKENDS_LUS.filter((b) => b.capacites)} />}

      {onglet === 'placement' && (
        <div className="space-y-4">
          <Card>
            <CardHeader
              titre="Placement d’un Espace Cloud"
              sousTitre="Un espace vit sur un seul socle. Il n’en change que vide : un réseau privé ne chevauche pas deux hyperviseurs."
              actions={
                <Select
                  value={espaceId}
                  onChange={(e) => {
                    setEspaceId(e.target.value)
                    setSocleChoisi('')
                  }}
                  className="w-auto"
                >
                  {ESPACES_LUS.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.code} — {e.offreNom}
                    </option>
                  ))}
                </Select>
              }
            />
            {espace && (
              <>
                <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <StatTile
                    libelle="Processeur"
                    valeur={`${espace.usage.vcpu}/${espace.quota.vcpu}`}
                    unite="vCPU"
                    ton={espace.usage.vcpu / espace.quota.vcpu > 0.85 ? 'warn' : 'violet'}
                  />
                  <StatTile
                    libelle="Mémoire"
                    valeur={`${espace.usage.ramGo}/${espace.quota.ramGo}`}
                    unite="Go"
                  />
                  <StatTile
                    libelle="Machines"
                    valeur={VMS_LUES.filter((v) => v.espaceId === espace.id).length}
                  />
                  <StatTile libelle="Site" valeur={SITE_COURT[espace.site]} detail={espace.cidr} />
                </div>

                <div className="flex flex-wrap items-end gap-3 border-t border-g-100 pt-4">
                  <Field label="Socle de l’espace" className="min-w-[260px]">
                    <Select value={socleVise} onChange={(e) => setSocleChoisi(e.target.value)}>
                      {!socleVise && <option value="">Socle par défaut de la plateforme</option>}
                      {BACKENDS_LUS.filter((b) => b.statut === 'en_ligne' || b.id === socleActuel).map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.code} — {BACKEND_LABEL[b.type]} · {SITE_COURT[b.site]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <GatedAction
                    autorise={machinesEspace === 0 && socleVise !== socleActuel}
                    message={
                      machinesEspace > 0
                        ? `${espace.code} porte ${machinesEspace} machine${machinesEspace > 1 ? 's' : ''} : un espace ne change de socle que vide. Passez par une campagne de migration.`
                        : 'L’espace est déjà sur ce socle.'
                    }
                  >
                    <BoutonAction
                      libelle="Placer sur ce socle"
                      variant="primary"
                      size="md"
                      confirmation={{
                        ressource: espace.code,
                        titre: `Changer le socle de ${espace.code}`,
                        libelleAction: 'Placer',
                        pertes: [
                          'Les prochaines ressources de l’espace seront créées sur le nouveau socle',
                          'Les fonctions proposées au client changent avec le socle, et il le voit sur la fiche de l’espace',
                        ],
                      }}
                      operation={{
                        action: 'capacity.manage',
                        titre: `${espace.code} placé`,
                        detail: `Socle ${BACKENDS_LUS.find((b) => b.id === socleVise)?.code ?? socleVise}.`,
                        appel: () =>
                          requete('/admin/placements', {
                            methode: 'PUT',
                            corps: {
                              placements: [
                                {
                                  id: placementsEspace[0]?.id ?? `${espaceId}-${socleVise}`,
                                  espaceId,
                                  backendId: socleVise,
                                  percent: 100,
                                },
                              ],
                            },
                          }),
                        effet: () => placer(socleVise),
                        effetFinal: () => placements.recharger(),
                      }}
                    />
                  </GatedAction>
                </div>
              </>
            )}
          </Card>

          <Card padding={false}>
            <div className="border-b border-g-100 px-4 py-3.5">
              <CardHeader
                titre="Placement de tous les espaces"
                sousTitre="Le socle de chaque espace, tous clients confondus."
                className="mb-0"
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-max border-collapse">
                <thead>
                  <tr className="border-b border-g-300 bg-g-050">
                    {['Espace', 'Offre', 'Site', 'Socle', 'Machines', 'Statut'].map((h) => (
                      <th key={h} className="type-micro px-3 py-2 text-left font-semibold text-g-500">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ESPACES_LUS.map((e) => {
                    const pls = placements.items.filter((p) => p.espaceId === e.id)
                    return (
                      <tr key={e.id} className="border-b border-g-100 last:border-0">
                        <td className="px-3 py-2.5 font-mono text-[12px] font-semibold text-ink">
                          {e.code}
                        </td>
                        <td className="px-3 py-2.5 text-[12px] text-g-700">{e.offreNom}</td>
                        <td className="px-3 py-2.5 text-[12px] text-g-700">
                          {SITE_COURT[e.site]}
                        </td>
                        <td className="px-3 py-2.5">
                          {pls.length === 0 ? (
                            <span className="text-[12px] text-g-500">Socle par défaut</span>
                          ) : (
                            <span className="flex flex-wrap gap-1">
                              {pls.map((p) => {
                                const b = BACKENDS_LUS.find((x) => x.id === p.backendId)
                                return (
                                  <Badge
                                    key={p.backendId}
                                    tone={b?.souverain ? 'ok' : 'warn'}
                                    size="sm"
                                  >
                                    {b?.code ?? p.backendId}
                                  </Badge>
                                )
                              })}
                            </span>
                          )}
                        </td>
                        <td className="tnum px-3 py-2.5 text-[12px] text-g-700">
                          {VMS_LUES.filter((v) => v.espaceId === e.id).length}
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge tone={e.statut === 'active' ? 'ok' : 'warn'} dot size="sm">
                            {e.statut}
                          </Badge>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <Callout ton="violet" titre="Le socle est visible côté client">
            Un client qui doit prouver la localisation de ses données, ou savoir si une migration à
            chaud est possible sur telle machine, a besoin de cette information.
          </Callout>
        </div>
      )}

      {onglet === 'projection' && (
        <div className="space-y-4">
          <Card>
            <CardHeader
              titre="Projection de saturation"
              sousTitre="Extrapolation de la croissance observée sur 90 jours, socle par socle. Elle indique quand agir, pas ce qui va arriver."
            />
            <div className="overflow-x-auto rounded-[8px] border border-g-300">
              <table className="w-full min-w-max border-collapse">
                <thead>
                  <tr className="border-b border-g-300 bg-g-050">
                    {['Socle', 'Aujourd’hui', 'À 30 jours', 'À 60 jours', 'À 90 jours', 'Action recommandée'].map(
                      (h) => (
                        <th key={h} className="type-micro px-3 py-2 text-left font-semibold text-g-500">
                          {h}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {BACKENDS_LUS.filter((b) => b.saturation).map((b) => {
                    const s = b.saturation!
                    return (
                      <tr key={b.id} className="border-b border-g-100 last:border-0">
                        <td className="px-3 py-2.5">
                          <span className="block font-mono text-[12px] font-semibold text-ink">
                            {b.code}
                          </span>
                          <span className="block text-[11px] text-g-500">
                            {BACKEND_LABEL[b.type]} · {SITE_COURT[b.site]}
                          </span>
                        </td>
                        <td className="tnum px-3 py-2.5 text-[12px] text-g-700">
                          {pct(b.usage.vcpuPct)}
                        </td>
                        {[s.j30, s.j60, s.j90].map((v, i) => (
                          <td key={i} className="px-3 py-2.5">
                            <Badge tone={v > 95 ? 'err' : v > 85 ? 'warn' : 'ok'} size="sm">
                              {pct(v)}
                            </Badge>
                          </td>
                        ))}
                        <td className="px-3 py-2.5 text-[12px] text-g-700">
                          {s.j30 > 90
                            ? 'Ajouter des hôtes ou drainer maintenant'
                            : s.j60 > 90
                              ? 'Commander des hôtes ce mois-ci'
                              : s.j90 > 85
                                ? 'Prévoir au budget du trimestre'
                                : 'Aucune action requise'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {!estActif() && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                titre="Croissance observée"
                sousTitre="Processeur alloué sur la plateforme, 90 derniers jours."
              />
              <HistoriqueSimule>
              <div className="flex items-end gap-1">
                {trendSeries('cap-croissance', 90, vcpuPct - 22, vcpuPct).map((v, i) => (
                  <span
                    key={i}
                    className={cn(
                      'flex-1 rounded-t-sm',
                      v > 85 ? 'bg-warn' : v > 75 ? 'bg-p-600' : 'bg-p-300',
                    )}
                    style={{ height: `${20 + v}px` }}
                    title={`${pct(Math.round(v))}`}
                  />
                ))}
              </div>
              <div className="mt-2 flex justify-between text-[11px] text-g-500">
                <span>Il y a 90 jours</span>
                <span>Aujourd’hui</span>
              </div>
              </HistoriqueSimule>
              <KeyValueList
                className="mt-4 border-t border-g-100 pt-4"
                colonnes={1}
                items={[
                  { cle: 'Croissance mensuelle moyenne', valeur: '+ 7,4 % de vCPU alloué' },
                  { cle: 'Nouvelles organisations sur 90 jours', valeur: '3' },
                  { cle: 'Espaces créés sur 90 jours', valeur: '5' },
                  {
                    cle: 'Capacité résiduelle au rythme actuel',
                    valeur: 'Environ 4 mois avant 90 % d’allocation',
                  },
                ]}
              />
            </Card>

            <Card>
              <CardHeader
                titre="Plan d’extension"
                sousTitre="Ce qu’il faut commander, et à quelle date au plus tard."
              />
              <div className="space-y-2">
                {[
                  {
                    q: 'Ce trimestre',
                    quoi: '4 hôtes sur OS-ABJ-01',
                    d: 'Absorbe la croissance prévue et permet de drainer HV-RBX-01 sans dégrader le service.',
                    cout: 18_400_000,
                    urgent: true,
                  },
                  {
                    q: 'Prochain trimestre',
                    quoi: '2 baies de stockage à Grand-Bassam',
                    d: 'La capacité de sauvegarde hors site sature avant le calcul. C’est la contrainte la moins visible et la plus pénalisante.',
                    cout: 9_800_000,
                    urgent: false,
                  },
                  {
                    q: 'Dans six mois',
                    quoi: '6 hôtes sur CS-ABJ-03',
                    d: 'Reprise des charges de CL-GRA-01 dans le cadre de la trajectoire de sortie.',
                    cout: 27_600_000,
                    urgent: false,
                  },
                ].map((x) => (
                  <div
                    key={x.quoi}
                    className={cn(
                      'rounded-[6px] border px-3 py-2.5',
                      x.urgent ? 'border-warn/40' : 'border-g-300',
                    )}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="min-w-0 text-[13px] font-semibold text-ink">{x.quoi}</span>
                      <span className="flex shrink-0 items-center gap-2">
                        <Badge tone={x.urgent ? 'warn' : 'neutral'} size="sm">
                          {x.q}
                        </Badge>
                        <span className="tnum text-[12px] font-bold text-ink">{money(x.cout)}</span>
                      </span>
                    </div>
                    <p className="mt-1 text-[12px] leading-relaxed text-g-700">{x.d}</p>
                  </div>
                ))}
              </div>
              <Callout ton="info" className="mt-4" titre="La capacité de sauvegarde sature avant le calcul">
                C’est un piège classique : on dimensionne le calcul, on oublie que chaque machine
                supplémentaire produit des points de restauration, et le stockage hors site arrive à
                saturation le premier. Là, plus personne n’est conforme à la règle 3-2-1.
              </Callout>
            </Card>
          </div>
          )}
        </div>
      )}

      {onglet === 'marge' && (
        <div className="space-y-4">
          <Card padding={false}>
            <div className="border-b border-g-100 px-4 py-3.5">
              <CardHeader
                titre="Marge par socle"
                sousTitre="Coût d’infrastructure — matériel amorti, licences, énergie, hébergement — face au revenu qu’il porte."
                className="mb-0"
                actions={
                  <Badge tone={margeMoyenne > 40 ? 'ok' : 'warn'} size="sm">
                    Moyenne {pct(margeMoyenne, 1)}
                  </Badge>
                }
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-max border-collapse">
                <thead>
                  <tr className="border-b border-g-300 bg-g-050">
                    {['Socle', 'Technologie', 'Coût d’infrastructure', 'Revenu porté', 'Marge', 'Lecture'].map(
                      (h) => (
                        <th key={h} className="type-micro px-3 py-2 text-left font-semibold text-g-500">
                          {h}
                        </th>
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {[...MARGE_BACKENDS]
                    .sort((a, b) => b.marge - a.marge)
                    .map((m) => {
                      const socle = BACKENDS_LUS.find((b) => b.code === m.backend)
                      return (
                        <tr key={m.backend} className="border-b border-g-100 last:border-0">
                          <td className="px-3 py-2.5">
                            <span className="block font-mono text-[12px] font-semibold text-ink">
                              {m.backend}
                            </span>
                            {socle?.enSortie?.actif && (
                              <Badge tone="warn" size="sm">
                                En sortie
                              </Badge>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-[12px] text-g-700">{m.type}</td>
                          <td className="tnum px-3 py-2.5 text-[12px] text-g-700">
                            {money(m.coutInfra)}
                          </td>
                          <td className="tnum px-3 py-2.5 text-[12px] text-g-700">
                            {money(m.revenu)}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="flex items-center gap-2">
                              <span className="relative block h-2 w-20 overflow-hidden rounded-full bg-g-100">
                                <span
                                  className={cn(
                                    'absolute inset-y-0 left-0 rounded-full',
                                    m.marge > 50 ? 'bg-ok' : m.marge > 30 ? 'bg-p-600' : 'bg-warn',
                                  )}
                                  style={{ width: `${m.marge}%` }}
                                />
                              </span>
                              <span
                                className={cn(
                                  'tnum text-[12px] font-bold',
                                  m.marge > 50 ? 'text-ok' : m.marge > 30 ? 'text-ink' : 'text-warn',
                                )}
                              >
                                {pct(m.marge, 1)}
                              </span>
                            </span>
                          </td>
                          <td className="max-w-[32ch] px-3 py-2.5 text-[11px] leading-relaxed text-g-500">
                            {m.marge > 50
                              ? 'Socle libre, sans licence à payer. Le placement devrait le privilégier.'
                              : m.marge > 30
                                ? 'Marge correcte, licences comprises.'
                                : 'Licences propriétaires coûteuses. La sortie de ce socle améliore mécaniquement la marge.'}
                          </td>
                        </tr>
                      )
                    })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-g-300 bg-p-050">
                    <td colSpan={2} className="px-3 py-2.5 text-right text-[13px] font-bold text-ink">
                      Total
                    </td>
                    <td className="tnum px-3 py-2.5 text-[13px] font-bold text-ink">
                      {money(MARGE_BACKENDS.reduce((a, m) => a + m.coutInfra, 0))}
                    </td>
                    <td className="tnum px-3 py-2.5 text-[13px] font-bold text-ink">
                      {money(MARGE_BACKENDS.reduce((a, m) => a + m.revenu, 0))}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone="ok" size="sm">
                        {pct(
                          Math.round(
                            ((MARGE_BACKENDS.reduce((a, m) => a + m.revenu, 0) -
                              MARGE_BACKENDS.reduce((a, m) => a + m.coutInfra, 0)) /
                              MARGE_BACKENDS.reduce((a, m) => a + m.revenu, 0)) *
                              1000,
                          ) / 10,
                          1,
                        )}
                      </Badge>
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Callout ton="violet" titre="Marge par famille de socle">
              Socles libres : 49 à 57 %. Socles propriétaires : 24 à 31 %. L’écart correspond au coût
              des licences.
            </Callout>
            <Card>
              <CardHeader
                titre="Effet de la trajectoire de sortie"
                sousTitre="Marge projetée à la fin de la migration."
              />
              <div className="space-y-3">
                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[12px] text-g-700">Marge actuelle</span>
                    <span className="tnum text-[13px] font-bold text-ink">{pct(margeMoyenne, 1)}</span>
                  </div>
                  <span className="mt-1 block h-2.5 overflow-hidden rounded-full bg-g-100">
                    <span
                      className="block h-full rounded-full bg-p-600"
                      style={{ width: `${margeMoyenne}%` }}
                    />
                  </span>
                </div>
                <div>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[12px] text-g-700">
                      Marge projetée après sortie des socles propriétaires
                    </span>
                    <span className="tnum text-[13px] font-bold text-ok">{pct(51.2, 1)}</span>
                  </div>
                  <span className="mt-1 block h-2.5 overflow-hidden rounded-full bg-g-100">
                    <span className="block h-full rounded-full bg-ok" style={{ width: '51.2%' }} />
                  </span>
                </div>
              </div>
              <KeyValueList
                className="mt-4 border-t border-g-100 pt-4"
                colonnes={1}
                items={[
                  { cle: 'Licences économisées par an', valeur: money(28_800_000) },
                  { cle: 'Coût de la migration', valeur: money(9_400_000) },
                  { cle: 'Retour sur investissement', valeur: 'Moins de 5 mois' },
                  { cle: 'Fin de trajectoire', valeur: dateCourte('2027-06-30') },
                ]}
              />
              <ButtonLink size="sm" variant="secondary" className="mt-3.5" href="/admin/migration">
                Voir le plan de migration
              </ButtonLink>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Les plages d'adresses publiques d'un socle. Une IP commandée par un client
 * sort de ces plages ; quand elles sont pleines, la commande est refusée.
 */
function PlagesIp({ socles }: { socles: Backend[] }) {
  const [choisi, setChoisi] = useState('')
  const socle = socles.find((b) => b.id === choisi) ?? socles[0]
  const id = socle?.id ?? 'aucun'
  const endpoint = `/admin/backends/${encodeURIComponent(id)}/plages-ip`
  const plages = useCollection<PlageIp>(
    `plages-ip-${id}`,
    PLAGES_IP.filter((p) => p.backendId === id),
  )
  if (!socle) {
    return (
      <EmptyState
        titre="Aucun socle à doter"
        phrase="Les plages publiques se posent sur un socle OpenStack ou Proxmox VE déclaré. Déclarez-en un d’abord."
      />
    )
  }
  const distribue = socle.capacites?.includes('ip_dediee') ?? false
  return (
    <Card>
      <CardHeader
        titre="Plages d’adresses publiques"
        sousTitre="Une adresse commandée par un client sort des plages de son socle. La première adresse de chaque plage est la passerelle : elle n’est jamais attribuée."
        actions={
          <BoutonFormulaire
            libelle="Ajouter une plage"
            icone={<Plus size={14} />}
            action="capacity.manage"
            titre={`Ajouter une plage à ${socle.code}`}
            description="La plage doit être routée jusqu’à ce socle avant d’être ajoutée : la plateforme attribue les adresses, elle ne les annonce pas."
            champs={[{ id: 'cidr', label: 'Plage (CIDR)', placeholder: '102.176.40.0/28', obligatoire: true }]}
            libelleValider="Ajouter"
            operation={(v) => {
              const cidr = String(v.cidr).trim()
              return {
                titre: `Plage ${cidr} ajoutée à ${socle.code}`,
                appel: () => creerRessource(endpoint, { cidr }),
                effet: () =>
                  plages.creer({
                    id: plages.identifiant('plg'),
                    backendId: socle.id,
                    cidr,
                    total: Math.max(0, 2 ** (32 - Number(cidr.split('/')[1] ?? 32)) - 3),
                    attribuees: 0,
                  }),
                effetFinal: () => plages.recharger(),
              }
            }}
          />
        }
      />
      <div className="mb-4 max-w-xs">
        <Field label="Socle">
          <Select value={socle.id} onChange={(e) => setChoisi(e.target.value)}>
            {socles.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} · {BACKEND_LABEL[b.type]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {!distribue && (
        <Callout ton="warn" titre="Ce socle ne distribue pas d’adresse publique">
          Ses clients voient la fonction « non proposée ». Sur Proxmox VE, renseignez d’abord le pont public dans la
          connexion du socle ; une plage ajoutée avant reste inutilisée.
        </Callout>
      )}
      {plages.items.length === 0 ? (
        <p className="mt-3 text-[12.5px] leading-relaxed text-g-700">
          Aucune plage sur {socle.code} : toute commande d’adresse publique y est refusée.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[520px] text-left">
            <thead>
              <tr className="border-b border-g-300">
                {['Plage', 'Attribuables', 'Attribuées', 'Libres', ''].map((t) => (
                  <th key={t} className="px-3 py-2">
                    <MicroLabel>{t}</MicroLabel>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {plages.items.map((p) => (
                <tr key={p.id} className="border-b border-g-100 last:border-0">
                  <td className="px-3 py-2.5 font-mono text-[12px] font-semibold text-ink">{p.cidr}</td>
                  <td className="px-3 py-2.5 text-[12px] text-g-700">{num(p.total)}</td>
                  <td className="px-3 py-2.5 text-[12px] text-g-700">{num(p.attribuees)}</td>
                  <td className="px-3 py-2.5 text-[12px] text-g-700">
                    {p.total - p.attribuees > 0 ? num(p.total - p.attribuees) : <Badge tone="warn" size="sm">Épuisée</Badge>}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <GatedAction
                      autorise={p.attribuees === 0}
                      message="Des adresses de cette plage sont attribuées : libérez-les d’abord."
                    >
                      <BoutonAction
                        libelle="Retirer"
                        variant="ghost"
                        confirmation={{
                          ressource: p.cidr,
                          titre: `Retirer la plage ${p.cidr} ?`,
                          pertes: ['Plus aucune adresse de cette plage ne pourra être commandée'],
                          libelleAction: 'Retirer',
                        }}
                        operation={{
                          action: 'capacity.manage',
                          titre: `Plage ${p.cidr} retirée de ${socle.code}`,
                          appel: () => supprimerRessource(endpoint, p.id, p.cidr),
                          effet: () => plages.supprimer(p.id),
                          effetFinal: () => plages.recharger(),
                        }}
                      />
                    </GatedAction>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
