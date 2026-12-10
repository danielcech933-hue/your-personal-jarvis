import { createFileRoute } from '@tanstack/react-router';
import { RoomStudio } from '@/components/RoomStudio';
import studioCss from '@/studio.css?url';
export const Route = createFileRoute('/studio')({
  ssr: false,
  head: () => ({ meta: [
    { title: 'ROOM AI STUDIO – 3D editor interiérů' },
    { name: 'description', content: 'Navrhujte vlastní pokoj ve 3D pomocí nábytku, okamžitých úprav a českých textových příkazů.' },
    { property: 'og:title', content: 'ROOM AI STUDIO – 3D editor interiérů' },
    { property: 'og:description', content: 'Vlastní pokoj, 3D nábytek a české příkazy v jednom interaktivním studiu.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' },
  ], links: [{ rel: 'stylesheet', href: studioCss }] }),
  component: RoomStudio,
});