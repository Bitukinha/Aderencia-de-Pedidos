import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type DelayedOrder, MESES, type MesType } from "@/data/orders";

interface Props {
  open: boolean;
  onClose: () => void;
  /** Devolve true se gravou; o formulário só fecha nesse caso. */
  onSave: (order: DelayedOrder) => Promise<boolean>;
  order?: DelayedOrder | null;
  segmentos: string[];
}

// Gerado a cada abertura: mês e ano começam no mês atual (antes era sempre Janeiro).
const emptyOrder = (): DelayedOrder => ({
  numero: "",
  cliente: "",
  produto: "",
  quantidade: "",
  dataPrevista: "",
  dataEntregue: "",
  diasAtraso: 0,
  motivo: "",
  mes: MESES[new Date().getMonth()],
  ano: new Date().getFullYear(),
  segmento: "",
});

/** Mês e ano de uma data "aaaa-mm-dd" do campo de data. */
function mesAnoDaData(iso: string): { mes: MesType; ano: number } | null {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(iso);
  if (!m) return null;
  const idx = Number(m[2]) - 1;
  return idx >= 0 && idx < 12 ? { mes: MESES[idx], ano: Number(m[1]) } : null;
}

export function OrderFormDialog({ open, onClose, onSave, order, segmentos }: Props) {
  const [form, setForm] = useState<DelayedOrder>(emptyOrder);
  const [salvando, setSalvando] = useState(false);
  // Enquanto o usuário não escolher o mês à mão, ele acompanha a data prevista.
  const [mesManual, setMesManual] = useState(false);

  useEffect(() => {
    setForm(order ?? emptyOrder());
    setMesManual(!!order);
    setSalvando(false);
  }, [order, open]);

  const set = (field: keyof DelayedOrder, value: string | number) =>
    setForm((prev) => {
      const updated = { ...prev, [field]: value };
      if (field === "dataPrevista" && !mesManual) {
        const ma = mesAnoDaData(String(value));
        if (ma) Object.assign(updated, ma);
      }
      if ((field === "dataPrevista" || field === "dataEntregue") && updated.dataPrevista && updated.dataEntregue) {
        const prevista = new Date(updated.dataPrevista);
        const entregue = new Date(updated.dataEntregue);
        if (!isNaN(prevista.getTime()) && !isNaN(entregue.getTime())) {
          updated.diasAtraso = Math.max(0, Math.round((entregue.getTime() - prevista.getTime()) / 86400000));
        }
      }
      return updated;
    });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvando || !form.cliente || !form.produto || !form.dataPrevista) return;
    setSalvando(true);
    const ok = await onSave({ ...form, numero: form.numero.trim() || "SN" });
    setSalvando(false);
    if (ok) onClose();
  };

  const selectClass = "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{order ? "Editar Pedido" : "Novo Pedido Atrasado"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Número do Pedido</Label>
              <Input value={form.numero} onChange={(e) => set("numero", e.target.value)} placeholder="Ex: 12345 (deixe em branco para SN)" />
            </div>
            <div className="space-y-1.5">
              <Label>Cliente</Label>
              <Input value={form.cliente} onChange={(e) => set("cliente", e.target.value)} placeholder="Nome do cliente" required />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Segmento</Label>
              <select value={form.segmento} onChange={(e) => set("segmento", e.target.value)} className={selectClass}>
                <option value="">Selecione...</option>
                {segmentos.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Produto</Label>
              <Input value={form.produto} onChange={(e) => set("produto", e.target.value)} placeholder="Nome do produto" required />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label>Quantidade</Label>
              <Input value={form.quantidade} onChange={(e) => set("quantidade", e.target.value)} placeholder="Ex: 14.000" />
            </div>
            <div className="space-y-1.5">
              <Label>Mês</Label>
              <select
                value={form.mes}
                onChange={(e) => {
                  setMesManual(true);
                  set("mes", e.target.value);
                }}
                className={selectClass}
              >
                {MESES.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Ano</Label>
              <Input type="number" min={2020} max={2030} value={form.ano} onChange={(e) => set("ano", Number(e.target.value))} required />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label>Data Prevista</Label>
              <Input type="date" value={form.dataPrevista} onChange={(e) => set("dataPrevista", e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label>Data Entregue</Label>
              <Input type="date" value={form.dataEntregue} onChange={(e) => set("dataEntregue", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Dias Atraso</Label>
              <Input
                type="number" min={0} value={form.diasAtraso}
                onChange={(e) => set("diasAtraso", Number(e.target.value))}
                readOnly={!!(form.dataPrevista && form.dataEntregue)}
                className={form.dataPrevista && form.dataEntregue ? "bg-muted cursor-not-allowed" : ""}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Motivo</Label>
            <Input value={form.motivo} onChange={(e) => set("motivo", e.target.value)} placeholder="Motivo do atraso (opcional)" />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={salvando}>
              {salvando ? "Salvando..." : order ? "Salvar" : "Incluir"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
