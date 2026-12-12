"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Ticket } from "@/components/ticket";
import { api, type Order } from "@/lib/api";
import { orderNumber, shortTime } from "@/lib/orders";

type FullOrder = Order & { tipo?: string; store_name?: string; delivery_mode?: string; postal_code?: string; subtotal?: number | string; discounts?: number | string };

const date = (value?: string) => value?.slice(0, 10).split("-").reverse().join("/") ?? "";
const amount = (value: unknown) => `$ ${Number(value || 0).toLocaleString("es-AR", { maximumFractionDigits: 0 })}`;

export default function PrintOrderPage() {
  const { id } = useParams<{ id: string }>();
  const [order, setOrder] = useState<FullOrder | null>(null);

  useEffect(() => {
    api<FullOrder>(`/orders/${id}`).then(setOrder).catch(() => {});
  }, [id]);

  const pickup = order && (order.tipo === "retiro" || String(order.delivery_mode || "").toLowerCase().includes("retiro"));
  const start = shortTime(order?.time_window_start);
  const end = shortTime(order?.time_window_end);
  const time = start && end ? `${start} - ${end}` : start ? `desde ${start}` : end ? `hasta ${end}` : "";

  return (
    <Ticket ready={Boolean(order)}>
      {order && (
        <>
          <h1>Pedido {orderNumber(order)} - {new Date().toLocaleString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</h1>
          <h2>CLIENTE</h2>
          <div>{order.customer_name}</div>
          {order.dni && <div>DNI: {order.dni}</div>}
          {order.phone && <div>Tel: {order.phone}</div>}
          {pickup ? (
            <>
              <h2>RETIRO EN LOCAL</h2>
              <div>{order.store_name || "Animalia"}</div>
              <div>Fecha: {date(order.scheduled_delivery_date)}</div>
            </>
          ) : (
            <>
              <h2>ENTREGA</h2>
              <div>{order.address}</div>
              {order.between_streets && <div>e/ {order.between_streets}</div>}
              <div>{order.city || "Mar del Plata"}{order.postal_code ? ` - ${order.postal_code}` : ""}</div>
              {time && <div>Horario: {time}</div>}
              <div>Reparto: {date(order.scheduled_delivery_date)}</div>
            </>
          )}
          {Boolean(order.items?.length) && (
            <>
              <h2>PRODUCTOS</h2>
              {order.items!.map((item, index) => (
                <div key={index}>{Number(item.quantity || 1)} x {item.product_name}{item.product_code ? ` [${item.product_code}]` : ""}</div>
              ))}
            </>
          )}
          <h2>PAGO</h2>
          {Number(order.subtotal) > 0 && <div>Subtotal: {amount(order.subtotal)}</div>}
          {Number(order.discounts) > 0 && <div>Descuentos: {amount(order.discounts)}</div>}
          <div>TOTAL: {amount(order.total)}</div>
          {order.payment_method && <div>Forma: {order.payment_method}</div>}
          <div>Estado: {order.payment_status === "cobrado" ? "COBRADO" : order.payment_status === "corroborar_pago" ? "A CORROBORAR" : "A COBRAR"}</div>
          {order.payment_status !== "cobrado" && Number(order.amount_to_collect) > 0 && <div>A cobrar: {amount(order.amount_to_collect)}</div>}
          {order.customer_note && (<><h2>NOTA CLIENTE</h2><div className="whitespace-pre-wrap">{order.customer_note}</div></>)}
          {order.internal_notes && (<><h2>OBSERVACIONES</h2><div className="whitespace-pre-wrap">{order.internal_notes}</div></>)}
        </>
      )}
    </Ticket>
  );
}
