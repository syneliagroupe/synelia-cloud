'use client'

import { ESPACES } from '@/lib/mock'
import { BACKEND_LABEL, CAPACITE_LIBELLE, type CapaciteSocle, type EspaceCloud } from '@/lib/types'
import { EmptyState } from '@/components/composition/states'
import { useCollection } from './atelier'
import { useEspace } from './contexte'

/**
 * Ce que le socle d'un Espace propose — l'Espace courant, ou celui d'une
 * ressource (`espaceId`) quand la fiche n'est pas celle de l'Espace sélectionné.
 * `capacites` absent veut dire « inconnu » : on laisse faire, le `422 non_porte`
 * du backend reste le garde-fou.
 */
export function useCapacite(capacite: CapaciteSocle, espaceId?: string) {
  const courant = useEspace()
  const { items } = useCollection<EspaceCloud>('espaces', ESPACES)
  const espace = items.find((e) => e.id === espaceId) ?? courant
  const socle = espace.backendType ? ` (${BACKEND_LABEL[espace.backendType]})` : ''
  return {
    presente: espace.capacites?.includes(capacite) ?? true,
    raison: `${CAPACITE_LIBELLE[capacite]} : non proposé sur le socle de l’espace ${espace.code}${socle}.`,
  }
}

/** Sixième état d'écran : la section existe, mais pas sur le socle de cet Espace. */
export function SectionNonProposee({ capacite }: { capacite: CapaciteSocle }) {
  const { raison } = useCapacite(capacite)
  return (
    <EmptyState
      titre={`${CAPACITE_LIBELLE[capacite]} : non proposé ici`}
      phrase={`${raison} Choisissez un autre espace dans le panneau, ou créez-en un sur un socle qui le propose : vos ressources existantes ne changent pas.`}
      action={{ libelle: 'Créer un espace', href: '/app/espaces/new' }}
    />
  )
}

/** Pour un `layout.tsx` : toute la route attend une fonction du socle courant. */
export function GardeCapacite({ capacite, children }: { capacite: CapaciteSocle; children: React.ReactNode }) {
  return useCapacite(capacite).presente ? children : <SectionNonProposee capacite={capacite} />
}
