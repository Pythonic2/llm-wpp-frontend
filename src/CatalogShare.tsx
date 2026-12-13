import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, ExternalLink, Link2Off, MessageCircle, Share2, Store, X } from "lucide-react";
import { companyPath, errorMessage, http } from "./api";
import type { CatalogItem } from "./commercialApi";
import "./store.css";

type Share = { token: string; item_id: string | null };
type Props = { companyId: string; item?: Pick<CatalogItem, "id" | "name" | "is_active" | "price_mode"> };

export function CatalogShare({ companyId, item }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState("");
  const [revoking, setRevoking] = useState(false);
  const cache = useQueryClient();
  const queryKey = ["catalog-links", companyId];
  const path = companyPath(companyId, "catalog/links/");
  const itemId = item?.id ?? null;
  const links = useQuery({
    queryKey, queryFn: async () => (await http.get<Share[]>(path)).data, staleTime: 30000,
  });
  const active = links.data?.find(link => link.item_id === itemId);
  const url = active ? new URL("/loja/" + encodeURIComponent(active.token), location.origin).href : "";
  const text = item ? "Confira " + item.name + " na nossa loja\n" : "Confira nosso catálogo\n";
  const change = useMutation({
    mutationFn: async (revoke: boolean) => {
      if (revoke) {
        if (!active) throw new Error("Atualize os links.");
        await http.delete(path, { params: { token: active.token } });
        return null;
      }
      return (await http.post<Share>(path, { item_id: itemId })).data;
    },
    onSuccess: link => {
      cache.setQueryData<Share[]>(queryKey, (current = []) => [
        ...current.filter(row => row.item_id !== itemId), ...(link ? [link] : []),
      ]);
      setRevoking(false);
      setMessage(link ? "Link disponível para compartilhar." : "O link anterior foi desativado.");
      void cache.invalidateQueries({ queryKey });
    },
    onError: e => setMessage(errorMessage(e)),
  });
  const disabled = !!item && !item.is_active;
  function open() {
    setMessage("");
    setRevoking(false);
    dialog.current?.showModal();
  }
  const button = <button type="button" className={item ? "button button-secondary button-small" : "button button-primary"}
    onClick={open} disabled={disabled && !active} aria-label={item ? "Compartilhar " + item.name : "Compartilhar catálogo"}>
    <Share2 size={15} />{item ? "Compartilhar" : "Compartilhar catálogo"}
  </button>;
  return <>
    {item ? button : <section className="panel store-share">
      <span><Store size={23} /></span>
      <div><h2>Catálogo público</h2>
        <p>{active ? "Link ativo. Os itens ativos de todas as unidades aparecem na vitrine." :
          "Compartilhe a vitrine inteira ou use Compartilhar ao lado de um item."}</p>
      </div>{button}
    </section>}
    <dialog className="store-dialog" ref={dialog} aria-label="Compartilhar vitrine">
      <div className="store-row"><span className="store-tag">{item ? "Item individual" : "Catálogo completo"}</span>
        <button type="button" aria-label="Fechar" onClick={() => dialog.current?.close()}><X size={20} /></button>
      </div>
      <h2>{item?.name || "Compartilhar catálogo"}</h2>
      <p>{item ? "Quem receber este link verá apenas este item." :
        "Quem receber este link verá os itens ativos de todas as unidades, incluindo novos cadastros, fotos e preços públicos."}</p>
      {disabled ? <p>Este link fica indisponível enquanto o item estiver inativo.</p> :
        <p>Compras exigem preço fixo e Mercado Pago habilitado. Pagamentos de teste não geram receita.</p>}
      {links.isError ? <button className="button button-secondary" onClick={() => void links.refetch()}>Recarregar links</button> :
        links.isPending ? <p>Consultando links…</p> : active ? <>
          {!revoking && !disabled && <>
            <input aria-label="Link público" value={url} readOnly onFocus={e => e.target.select()} />
            <div className="store-buttons">
              <button className="button button-primary" onClick={async () => {
                try { await navigator.clipboard.writeText(url); setMessage("Link copiado."); }
                catch { setMessage("Selecione o endereço acima e copie manualmente."); }
              }}><Copy size={15} />Copiar link</button>
              <a className="button button-secondary" href={"https://wa.me/?text=" + encodeURIComponent(text + url)}
                target="_blank" rel="noreferrer"><MessageCircle size={16} />Enviar por WhatsApp</a>
              <a className="button button-secondary" href={url} target="_blank" rel="noreferrer"><ExternalLink size={15} />Abrir</a>
            </div></>}
          {revoking ? <>
            <p>Este endereço vai parar de funcionar. Checkouts já emitidos continuam válidos.</p>
            <div className="store-buttons">
              <button className="button button-secondary" onClick={() => setRevoking(false)}>Cancelar</button>
              <button className="button button-primary" disabled={change.isPending} onClick={() => change.mutate(true)}>Confirmar desativação</button>
            </div></> :
            <button className="store-revoke" onClick={() => { setMessage(""); setRevoking(true); }}><Link2Off size={15} />Desativar link</button>}
        </> : <button className="button button-primary" disabled={disabled || change.isPending} onClick={() => change.mutate(false)}>
          {change.isPending ? "Ativando…" : "Ativar link público"}</button>}
      {message && <p role="status">{message}</p>}
    </dialog>
  </>;
}
