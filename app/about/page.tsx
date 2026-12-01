"use client";

import Image from "next/image";
import { IconMapPin } from "@tabler/icons-react";
import { PublicPage } from "@/components/PublicPage";
import { Button } from "@/components/ui/button";
import { useFachadaImageUrl } from "@/lib/hooks/useFachadaImageUrl";

const STORY_P1 =
  "Bloom es una cafetería familiar creada por Bárbara y Agustín como un proyecto lleno de amor, desafío y vocación. Somos un espacio cálido y de encuentro, donde ofrecemos cafés clásicos, sabores tradicionales y comidas caseras, elaboradas con ingredientes de calidad y ese toque hogareño que te hace sentir como en casa.";

const STORY_P2 =
  "Nuestros hijos forman parte de nuestro día a día, y esa esencia familiar se refleja en el ambiente, en el equipo y en la forma en que recibimos a cada cliente. En Bloom buscamos que todos se sientan bienvenidos, cómodos y felices de volver.";

export default function AboutPage() {
  const fachadaSrc = useFachadaImageUrl();

  return (
    <PublicPage>
      <div className="mx-auto grid max-w-5xl gap-6 px-4 pt-6 lg:grid-cols-2 lg:items-center lg:gap-10 lg:pt-12">
        <div className="relative aspect-[4/3] overflow-hidden rounded-card bg-gold-soft lg:aspect-[4/5]">
          <Image src={fachadaSrc} alt="Fachada de Bloom en Mar del Plata" fill priority sizes="(min-width: 1024px) 500px, 100vw" className="object-cover" />
        </div>
        <div className="space-y-4">
          <h1 className="text-4xl font-bold leading-tight text-brand lg:text-5xl">Familia, café y vocación</h1>
          <p className="max-w-prose text-lg leading-relaxed">{STORY_P1}</p>
          <p className="max-w-prose text-lg leading-relaxed">{STORY_P2}</p>
          <Button asChild block className="sm:w-auto">
            <a href="https://maps.google.com/?q=Almirante+Brown+2005+Mar+del+Plata" target="_blank" rel="noopener noreferrer">
              <IconMapPin size={24} /> Cómo llegar
            </a>
          </Button>
        </div>
      </div>
    </PublicPage>
  );
}
