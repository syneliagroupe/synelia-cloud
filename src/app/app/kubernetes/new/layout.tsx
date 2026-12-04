import type { Metadata } from 'next'
import { GardeCapacite } from '@/components/app/capacite'

/**
 * Une page « use client » ne peut pas exporter `metadata`. Ce layout minimal
 * nomme l'onglet du navigateur, et arrête l'assistant quand le socle de
 * l'Espace courant ne propose pas Kubernetes.
 */
export const metadata: Metadata = {
  title: 'Nouveau cluster Kubernetes',
  description: 'Version, control plane, pools de workers, modules et estimation du coût.',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <GardeCapacite capacite="k8s">{children}</GardeCapacite>
}
