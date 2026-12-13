'use client';

import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { enlaceWa, type Miembro } from '@/lib/whatsapp';

const caja = 'min-h-11 rounded-lg border border-tierra/30 bg-white px-3 py-2 text-base';

export function BotonWhatsapp({ texto, equipo, telefono, etiqueta }: { texto: string; equipo?: Miembro[]; telefono?: string | null; etiqueta: string }) {
  const [destino, setDestino] = useState('');
  const tel = equipo ? (equipo.find((m) => m.id === destino)?.telefono ?? null) : (telefono ?? null);
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {equipo && (
        <select aria-label={`Destinatario: ${etiqueta}`} value={destino} onChange={(ev) => setDestino(ev.target.value)} className={caja}>
          <option value="">Elegir en WhatsApp</option>
          {equipo.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
        </select>
      )}
      <a href={enlaceWa(tel, texto)} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-fucsia/40 px-4 font-medium text-fucsia">
        <MessageCircle size={18} aria-hidden="true" />{etiqueta}
      </a>
    </span>
  );
}
