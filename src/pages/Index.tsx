import { useState, useMemo, useEffect, useRef } from "react";
import { MonthDashboard } from "@/components/MonthDashboard";
import { Footer } from "@/components/Footer";
import { ComparisonChart } from "@/components/ComparisonChart";
import { Filters } from "@/components/Filters";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Download, Plus, PlusCircle, X, Tags } from "lucide-react";
import { Link } from "react-router-dom";
import { exportToPdf } from "@/utils/exportPdf";
import { delayedOrders as initialOrders, type DelayedOrder, MESES, type MesType } from "@/data/orders";
import { supabase } from "@/integrations/supabase/client";
import { OrderFormDialog } from "@/components/OrderFormDialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useSegmentos } from "@/hooks/useSegmentos";
import nutrimilhoLogo from "@/assets/nutrimilho-logo.png";
import { toast } from "sonner";

// Abre a tela no mês atual (e no anterior, para o comparativo).
const hoje = new Date();
const MES_ATUAL = MESES[hoje.getMonth()];
const MESES_INICIAIS: MesType[] =
  hoje.getMonth() > 0 ? [MESES[hoje.getMonth() - 1], MES_ATUAL] : [MES_ATUAL];

/** Campos gravados na tabela (sem o id, que o banco gera). */
function paraBanco(o: DelayedOrder) {
  const { id: _id, ...campos } = o;
  return campos;
}

function msgErro(e: unknown) {
  const msg = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : "";
  if (!msg || /fetch|network|load failed/i.test(msg)) {
    return "sem conexão com o servidor. Confira a internet e tente de novo.";
  }
  return msg;
}

const Index = () => {
  const { segmentos } = useSegmentos();

  const [exporting, setExporting] = useState(false);
  const [orders, setOrders] = useState<DelayedOrder[]>(initialOrders);
  const [activeMeses, setActiveMeses] = useState<MesType[]>(MESES_INICIAIS);
  const [selectedAno, setSelectedAno] = useState<number>(hoje.getFullYear());
  // Pedidos no prazo "extra" por mês, gravados na tabela no_prazo_extra.
  // Chave "Mês-ano" (ex.: "Dezembro-2026").
  const [noPrazoExtra, setNoPrazoExtra] = useState<Record<string, number>>({});
  const timersExtra = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const periodStart = activeMeses[0];
  const periodEnd = activeMeses[activeMeses.length - 1];

  const setPeriod = (start: MesType, end: MesType) => {
    const startIndex = MESES.indexOf(start);
    const endIndex = MESES.indexOf(end);
    if (startIndex === -1 || endIndex === -1) return;

    const sliceStart = Math.min(startIndex, endIndex);
    const sliceEnd = Math.max(startIndex, endIndex);
    const newMonths = MESES.slice(sliceStart, sliceEnd + 1);
    setActiveMeses(newMonths);
  };
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<{ order: DelayedOrder; index: number } | null>(null);
  const [addMonthOpen, setAddMonthOpen] = useState(false);

  // Filters
  const [search, setSearch] = useState("");
  const [filterProduto, setFilterProduto] = useState("");
  const [filterMotivo, setFilterMotivo] = useState("");
  const [filterSegmento, setFilterSegmento] = useState("");

  // Para o comparativo: as chaves "Mês-ano" de todos os anos e, sem o ano,
  // os meses do ano selecionado.
  const noPrazo = useMemo(() => {
    const r: Record<string, number> = { ...noPrazoExtra };
    for (const m of MESES) r[m] = noPrazoExtra[`${m}-${selectedAno}`] ?? 0;
    return r;
  }, [noPrazoExtra, selectedAno]);

  const anos = useMemo(
    () => [...new Set([...orders.map(o => o.ano), hoje.getFullYear()])].sort(),
    [orders],
  );
  const availableMeses = MESES.filter((m) => !activeMeses.includes(m));

  // Filtered orders
  const filteredOrders = useMemo(() => {
    let result = orders.filter(o => o.ano === selectedAno);
    if (search) {
      const s = search.toLowerCase();
      result = result.filter(o => o.cliente.toLowerCase().includes(s) || o.produto.toLowerCase().includes(s));
    }
    if (filterProduto) result = result.filter(o => o.produto === filterProduto);
    if (filterMotivo) result = result.filter(o => o.motivo === filterMotivo);
    if (filterSegmento) result = result.filter(o => o.segmento === filterSegmento);
    return result;
  }, [orders, selectedAno, search, filterProduto, filterMotivo, filterSegmento]);

  const produtos = useMemo(() => [...new Set(orders.map(o => o.produto))].sort(), [orders]);
  const motivos = useMemo(() => [...new Set(orders.map(o => o.motivo))].sort(), [orders]);

  const handleExport = async () => {
    setExporting(true);
    try { await exportToPdf(); } finally { setExporting(false); }
  };

  // Grava primeiro e só mostra o pedido na tela se o banco confirmar; em caso
  // de erro avisa e devolve false para o formulário continuar aberto.
  const handleAdd = async (order: DelayedOrder): Promise<boolean> => {
    try {
      const { data, error } = await supabase
        .from("delayed_orders")
        .insert([paraBanco(order)])
        .select("id")
        .single();
      if (error) throw error;
      setOrders((prev) => [...prev, { ...order, id: (data as { id: number } | null)?.id }]);
    } catch (e) {
      toast.error(`Pedido não foi salvo: ${msgErro(e)}`);
      return false;
    }
    if (order.ano !== selectedAno) setSelectedAno(order.ano);
    if (!activeMeses.includes(order.mes)) {
      setActiveMeses((prev) => [...prev, order.mes].sort((a, b) => MESES.indexOf(a) - MESES.indexOf(b)));
    }
    toast.success(`Pedido salvo em ${order.mes}/${order.ano}`);
    return true;
  };

  useEffect(() => {
    // If Supabase is configured, try to fetch orders from the `delayed_orders` table
    (async () => {
        try {
          const { data, error } = await supabase.from("delayed_orders").select("*").order("id");
          if (error) throw error;
          if (data) {
            // map rows to DelayedOrder shape if necessary
            const rows = data.map((r: any) => ({
              id: r.id,
              numero: r.numero || "SN",
              cliente: r.cliente,
              produto: r.produto,
              quantidade: r.quantidade,
              dataPrevista: r.dataPrevista,
              dataEntregue: r.dataEntregue ?? "",
              diasAtraso: Number(r.diasAtraso) || 0,
              motivo: r.motivo || "",
              mes: r.mes as MesType,
              ano: Number(r.ano) || 2026,
              segmento: r.segmento || "",
            } as DelayedOrder));
            setOrders(rows);
          }
        } catch (e) {
          toast.error(`Não foi possível carregar os pedidos: ${msgErro(e)}`);
        }
      })();
      (async () => {
        try {
          const { data, error } = await (supabase as any).from("no_prazo_extra").select("ano, mes, quantidade");
          if (error) throw error;
          const r: Record<string, number> = {};
          for (const row of (data ?? []) as { ano: number; mes: string; quantidade: number }[]) {
            r[`${row.mes}-${row.ano}`] = row.quantidade;
          }
          setNoPrazoExtra(r);
        } catch (e) {
          toast.error(`Não foi possível carregar os pedidos no prazo (extra): ${msgErro(e)}`);
        }
      })();
  }, []);

  // Editar e excluir usam o id do pedido. Antes usavam a posição na lista
  // filtrada contra a lista completa (com filtro ativo pegava o pedido errado)
  // e, no banco, cliente + data prevista (que pode casar com vários pedidos).
  const handleEdit = async (order: DelayedOrder): Promise<boolean> => {
    const id = editingOrder?.order.id;
    if (id === undefined) return false;
    try {
      const { error } = await supabase.from("delayed_orders").update(paraBanco(order)).eq("id", id);
      if (error) throw error;
    } catch (e) {
      toast.error(`Alteração não foi salva: ${msgErro(e)}`);
      return false;
    }
    setOrders((prev) => prev.map((o) => (o.id === id ? { ...order, id } : o)));
    setEditingOrder(null);
    toast.success("Pedido atualizado");
    return true;
  };

  const handleDelete = async (index: number) => {
    const order = filteredOrders[index];
    if (order?.id === undefined) return;
    if (!window.confirm(`Confirmar exclusão do pedido de ${order.cliente}?`)) return;
    try {
      const { error } = await supabase.from("delayed_orders").delete().eq("id", order.id);
      if (error) throw error;
    } catch (e) {
      toast.error(`Pedido não foi excluído: ${msgErro(e)}`);
      return;
    }
    setOrders((prev) => prev.filter((o) => o.id !== order.id));
    toast.success("Pedido excluído");
  };

  // Atualiza na hora e grava no banco 0,8 s depois da última tecla.
  const handleNoPrazoChange = (mes: MesType, value: number) => {
    const ano = selectedAno;
    const quantidade = Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
    const chave = `${mes}-${ano}`;
    setNoPrazoExtra((prev) => ({ ...prev, [chave]: quantidade }));
    clearTimeout(timersExtra.current[chave]);
    timersExtra.current[chave] = setTimeout(async () => {
      try {
        const { error } = await (supabase as any)
          .from("no_prazo_extra")
          .upsert({ ano, mes, quantidade, updated_at: new Date().toISOString() }, { onConflict: "ano,mes" });
        if (error) throw error;
      } catch (e) {
        toast.error(`Pedidos no prazo (extra) de ${mes} não foram salvos: ${msgErro(e)}`);
      }
    }, 800);
  };

  const openEdit = (order: DelayedOrder, globalIndex: number) => {
    setEditingOrder({ order, index: globalIndex });
  };

  const addMonth = (mes: MesType) => {
    setActiveMeses((prev) => [...prev, mes].sort((a, b) => MESES.indexOf(a) - MESES.indexOf(b)));
    setAddMonthOpen(false);
  };

  const removeMonth = (mes: MesType) => {
    if (activeMeses.length <= 1) return;
    setActiveMeses((prev) => prev.filter((m) => m !== mes));
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <div className="flex-1 p-4 md:p-8">
        <div className="max-w-7xl mx-auto space-y-6">
          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex items-center gap-3">
              <img src={nutrimilhoLogo} alt="Nutrimilho" className="h-10 object-contain" />
              <div>
                <h1 className="text-2xl font-bold text-foreground">Indicador de Aderência</h1>
                <p className="text-sm text-muted-foreground">Acompanhamento de entregas</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <ThemeToggle />

              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">Período</span>
                <select
                  value={periodStart}
                  onChange={(e) => setPeriod(e.target.value as MesType, periodEnd)}
                  className="h-9 rounded-md border border-input bg-background px-3 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {MESES.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
                <span className="text-xs text-muted-foreground">até</span>
                <select
                  value={periodEnd}
                  onChange={(e) => setPeriod(periodStart, e.target.value as MesType)}
                  className="h-9 rounded-md border border-input bg-background px-3 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {MESES.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>

              {/* Year selector */}
              <select
                value={selectedAno}
                onChange={(e) => setSelectedAno(Number(e.target.value))}
                className="h-9 rounded-md border border-input bg-background px-3 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {anos.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
              <Button onClick={() => setDialogOpen(true)} className="gap-2" size="sm">
                <Plus size={16} /> Novo Pedido
              </Button>
              <Link to="/segmentos">
                <Button variant="outline" className="gap-2" size="sm">
                  <Tags size={16} /> Segmentos
                </Button>
              </Link>
              <Button variant="outline" onClick={handleExport} disabled={exporting} className="gap-2" size="sm">
                <Download size={16} />
                {exporting ? "Gerando..." : "PDF"}
              </Button>
            </div>
          </div>

          {/* Filters */}
          <Filters
            search={search} onSearchChange={setSearch}
            filterProduto={filterProduto} onFilterProdutoChange={setFilterProduto}
            filterMotivo={filterMotivo} onFilterMotivoChange={setFilterMotivo}
            filterSegmento={filterSegmento} onFilterSegmentoChange={setFilterSegmento}
            produtos={produtos} motivos={motivos} segmentos={segmentos}
          />

          {/* Month tabs */}
          <div className="flex flex-wrap items-center gap-2">
            {activeMeses.map((mes) => (
              <Badge key={mes} variant="secondary" className="text-sm px-3 py-1.5 gap-1.5">
                {mes}
                {activeMeses.length > 1 && (
                  <button onClick={() => removeMonth(mes)} className="ml-1 hover:text-destructive transition-colors">
                    <X size={12} />
                  </button>
                )}
              </Badge>
            ))}
            {availableMeses.length > 0 && (
              <div className="relative">
                <Button variant="ghost" size="sm" onClick={() => setAddMonthOpen(!addMonthOpen)} className="gap-1 text-muted-foreground">
                  <PlusCircle size={14} /> Adicionar mês
                </Button>
                {addMonthOpen && (
                  <div className="absolute top-full left-0 mt-1 z-50 bg-popover border rounded-md shadow-md p-1 min-w-[140px] max-h-60 overflow-y-auto">
                    {availableMeses.map((mes) => (
                      <button
                        key={mes}
                        onClick={() => addMonth(mes)}
                        className="w-full text-left px-3 py-1.5 text-sm rounded-sm hover:bg-accent hover:text-accent-foreground transition-colors"
                      >
                        {mes}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Comparison charts */}
          {activeMeses.length >= 2 && (
            <div data-pdf-section="comparativo">
              <h2 className="text-lg font-bold text-foreground mb-3">Comparativo</h2>
              <ComparisonChart orders={filteredOrders} noPrazo={noPrazo} activeMeses={activeMeses} anos={anos} />
            </div>
          )}

          {/* Month dashboards */}
          {activeMeses.map((mes) => (
            <div key={mes} data-pdf-section={mes.toLowerCase()}>
              <MonthDashboard
                mes={mes}
                orders={filteredOrders}
                noPrazo={noPrazo[mes] ?? 0}
                onNoPrazoChange={(v) => handleNoPrazoChange(mes, v)}
                onEdit={openEdit}
                onDelete={handleDelete}
                isAuthenticated={true}
              />
            </div>
          ))}
        </div>
      </div>

      <Footer />

      {/* Dialogs */}
      <OrderFormDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onSave={handleAdd} segmentos={segmentos} />
      <OrderFormDialog open={editingOrder !== null} onClose={() => setEditingOrder(null)} onSave={handleEdit} order={editingOrder?.order} segmentos={segmentos} />
    </div>
  );
};

export default Index;
