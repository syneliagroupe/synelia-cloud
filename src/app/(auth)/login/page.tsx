import type { Metadata } from 'next'
import Link from 'next/link'
import { KeyRound } from 'lucide-react'
import { Callout } from '@/components/composition/card'
import { FormulaireConnexionApi } from './formulaire-connexion'
import { FormulaireConnexionMaquette } from './formulaire-maquette'

export const metadata: Metadata = { title: 'Se connecter' }

// Rendu côté serveur à partir de la même variable que `estActif()` : le
// premier HTML montre déjà le bon parcours, sans bascule à l’hydratation.
const API_ACTIVE = !!process.env.NEXT_PUBLIC_API_URL
// Démo publique : un backend réel, mais des socles simulés et des comptes connus de tous.
const DEMO_PUBLIQUE = !!process.env.NEXT_PUBLIC_DEMO_PUBLIQUE

const COMPTES_DEMO = [
  ['admin@synelia.cloud', 'Synelia!2026', 'super admin, voit les deux socles'],
  ['kanga@demo.synelia.cloud', 'Demo!2026', 'client sur le socle OpenStack (Abidjan)'],
  ['lagune@demo.synelia.cloud', 'Demo!2026', 'client sur le socle Proxmox VE (Grand-Bassam)'],
]

export default function Connexion() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="type-h1">Se connecter</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-g-500">
          Accédez à votre espace client ou à votre espace super admin.{' '}
          {API_ACTIVE
            ? 'Vos identifiants sont vérifiés par l’API Synelia Cloud sur une connexion chiffrée.'
            : 'Démonstration locale : aucun identifiant réel n’est vérifié.'}
        </p>
      </div>

      {DEMO_PUBLIQUE && (
        <Callout ton="violet" titre="Démonstration publique">
          <p>
            Les socles OpenStack et Proxmox VE sont simulés : rien n’est réellement créé, aucun
            paiement ni courriel ne part. Les données sont partagées par tous les visiteurs et
            remises à zéro chaque nuit. La création de compte n’aboutit pas ici, faute de
            courriel de vérification : utilisez un de ces comptes.
          </p>
          <ul className="mt-2 space-y-1">
            {COMPTES_DEMO.map(([email, mdp, role]) => (
              <li key={email}>
                <span className="font-mono">{email}</span> · <span className="font-mono">{mdp}</span>{' '}
                <span className="text-g-500">({role})</span>
              </li>
            ))}
          </ul>
        </Callout>
      )}

      {API_ACTIVE ? (
        <FormulaireConnexionApi />
      ) : (
        <FormulaireConnexionMaquette />
      )}

      <Callout
        ton="violet"
        titre={
          <span className="flex items-center gap-1.5">
            <KeyRound size={13} />
            Authentification à plusieurs facteurs
          </span>
        }
      >
        Le second facteur (application d’authentification ou code de secours) et la durée de
        session suivent les règles de votre organisation. S’il est obligatoire, il vous sera
        demandé après la saisie de votre mot de passe.
      </Callout>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-g-100 pt-4 text-[13px]">
        <span className="text-g-500">
          Pas encore de compte ?{' '}
          <Link href="/signup" className="font-semibold text-p-700 hover:text-m-600">
            Créer un compte
          </Link>
        </span>
        <Link href="/statut" className="text-g-500 hover:text-p-700">
          Besoin d’aide ? Voir l’état des services
        </Link>
      </div>
    </div>
  )
}
