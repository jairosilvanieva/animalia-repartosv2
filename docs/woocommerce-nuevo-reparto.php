if ( ! defined('ABSPATH') ) exit;

add_action('woocommerce_order_status_changed', 'animalia_repartos_on_status_change', 25, 4);
function animalia_repartos_on_status_change( $order_id, $from, $to, $order ) {
    if ( ! $order ) return;
    if ( $order->get_meta('_animalia_repartos_notificado') ) return;
    if ( in_array($to, ['processing', 'completed'], true) ) {
        animalia_repartos_enviar( $order_id );
    }
}

add_action('woocommerce_checkout_order_processed', 'animalia_repartos_on_pending_manual', 25, 1);
function animalia_repartos_on_pending_manual( $order_id ) {
    $order = wc_get_order( $order_id );
    if ( ! $order ) return;
    if ( $order->get_meta('_animalia_repartos_notificado') ) return;
    if ( $order->get_status() !== 'pending' ) return;
    $metodo = strtolower( $order->get_payment_method_title() ?: '' );
    foreach ( ['dinero disponible en mercado pago o transferencia bancaria','modo + bbva','galicia + modo'] as $needle ) {
        if ( strpos($metodo, $needle) !== false ) { animalia_repartos_enviar( $order_id ); return; }
    }
}

function animalia_repartos_enviar( $order_id ) {
    // URL y KEY inline (sin define, para que ningun otro snippet las pueda pisar)
    $url = 'https://reparto.animalia.com.ar/api/orders/from-woocommerce';
    $key = 'CLAVE_AQUI'; // <-- pegar la clave nueva entre las comillas

    $order = wc_get_order( $order_id );
    if ( ! $order ) return;
    if ( $order->get_meta('_animalia_repartos_notificado') ) return;

    // Retiro en local -> lo maneja el modulo Retiros
    $envio = method_exists($order, 'get_shipping_method') ? $order->get_shipping_method() : '';
    $envio_low = strtolower( $envio );
    if ( strpos($envio_low, 'retiro') !== false || strpos($envio_low, 'sucursal') !== false ) {
        $order->update_meta_data('_animalia_repartos_notificado', 'skip_retiro');
        $order->save();
        return;
    }

    // ===== Direccion: calle + numero =====
    // Si el cliente eligio "otra direccion" usamos ENVIO; si no, FACTURACION.
    $calle  = trim( (string) ( $order->get_meta('_shipping_street_name')   ?: $order->get_meta('shipping_street_name') ) );
    $numero = trim( (string) ( $order->get_meta('_shipping_street_number') ?: $order->get_meta('shipping_street_number') ) );
    if ( $calle === '' ) $calle = trim( (string) $order->get_shipping_address_1() );

    if ( $calle !== '' ) {
        $dir_2  = trim( (string) $order->get_shipping_address_2() );
        $ciudad = trim( (string) $order->get_shipping_city() );
        $cp     = trim( (string) $order->get_shipping_postcode() );
    } else {
        $calle  = trim( (string) ( $order->get_meta('_billing_street_name')   ?: $order->get_meta('billing_street_name') ) );
        $numero = trim( (string) ( $order->get_meta('_billing_street_number') ?: $order->get_meta('billing_street_number') ) );
        if ( $calle === '' ) $calle = trim( (string) $order->get_billing_address_1() );
        $dir_2  = trim( (string) $order->get_billing_address_2() );
        $ciudad = trim( (string) $order->get_billing_city() );
        $cp     = trim( (string) $order->get_billing_postcode() );
    }

    if ( $ciudad === '' ) $ciudad = 'Mar del Plata';
    $direccion_envio = trim( $calle . ' ' . $numero );

    // CP fuera de MDP (los de MdP empiezan con 76)
    $cp = preg_replace('/^B?/i', '', $cp);
    if ( $cp && ! preg_match('/^76\d{2}$/', $cp) ) {
        $order->update_meta_data('_animalia_repartos_notificado', 'skip_fuera_mdp');
        $order->save();
        return;
    }

    $nombre_cliente = trim( $order->get_billing_first_name() . ' ' . $order->get_billing_last_name() );
    $telefono = $order->get_billing_phone() ?: '';
    $dni = $order->get_meta('_billing_dni') ?: '';

    // Piso/depto/referencia -> nota del cliente (sin pisar lo que escribio)
    $nota = trim( (string) $order->get_customer_note() );
    if ( $dir_2 !== '' ) {
        $ref = 'Piso/Depto/Ref: ' . $dir_2;
        $nota = ( $nota !== '' ) ? ( $nota . ' | ' . $ref ) : $ref;
    }

    $metodo_pago = $order->get_payment_method_title();

    // Botón de Mercado Pago: el pedido puede venir sin título de pago.
    if ( ! $metodo_pago ) {
        $id_metodo = $order->get_payment_method();
        $gateways  = WC()->payment_gateways()->payment_gateways();

        if ( $id_metodo && isset( $gateways[ $id_metodo ] ) ) {
            $metodo_pago = wp_strip_all_tags( $gateways[ $id_metodo ]->get_title() );
        } else {
            $metodo_pago = $id_metodo ?: '';
        }
    }
    $metodo_pago_id = $order->get_payment_method();

    $productos = [];
    foreach ( $order->get_items() as $item ) {
        $producto = $item->get_product();
        $productos[] = [
            'sku'             => $producto ? $producto->get_sku() : '',
            'nombre'          => $item->get_name(),
            'cantidad'        => $item->get_quantity(),
            'precio_unitario' => $order->get_item_subtotal($item, false),
            'total'           => $item->get_total(),
        ];
    }
    $descuentos = 0;
    foreach ( $order->get_items('coupon') as $coupon ) { $descuentos += (float) $coupon->get_discount(); }

    // =========================================================
    // FECHA Y FRANJA ELEGIDAS POR EL CLIENTE
    // (guardadas por el snippet de franjas horarias)
    // =========================================================
    $fecha_entrega  = $order->get_meta('fecha_entrega');       // ej: 2026-09-11 (Y-m-d) o ''
    $franja_entrega = $order->get_meta('franja_entrega');      // ej: Mañana (10:00 – 13:00)
    $franja_key     = $order->get_meta('franja_entrega_key');  // manana|mediodia|tarde|mismo_dia

    // Fecha del reparto: usamos la ELEGIDA por el cliente.
    // Si el pedido no la tiene (pedidos viejos / snippet inactivo) => HOY, como antes.
    $fecha_reparto = ( $fecha_entrega && preg_match('/^\d{4}-\d{2}-\d{2}$/', $fecha_entrega) )
        ? $fecha_entrega
        : date('Y-m-d');
    // =========================================================

    $payload = [
        'origen'             => 'woocommerce',
        'order_id'           => (int) $order->get_id(),
        'order_number'       => (string) $order->get_order_number(),
        'fecha'              => $order->get_date_created() ? $order->get_date_created()->date('Y-m-d H:i:s') : current_time('mysql'),
        'fecha_reparto'      => $fecha_reparto,
        'fecha_entrega'      => $fecha_entrega ?: null,
        'franja_entrega'     => $franja_entrega ?: '',
        'franja_entrega_key' => $franja_key ?: '',
        'nombre_cliente'     => $nombre_cliente,
        'telefono'           => $telefono,
        'dni'                => $dni,
        'direccion_envio'    => $direccion_envio,
        'ciudad'             => $ciudad,
        'codigo_postal'      => $cp,
        'nota'               => $nota,
        'productos'          => $productos,
        'metodo_pago'        => $metodo_pago,
        'metodo_pago_id'     => $metodo_pago_id,
        'subtotal'           => (float) $order->get_subtotal(),
        'descuentos'         => $descuentos,
        'total'              => (float) $order->get_total(),
        'modalidad_envio'    => $envio,
        'estado_woocommerce' => $order->get_status(),
        'pagado'             => in_array($order->get_status(), ['processing', 'completed'], true),
    ];

    $response = wp_remote_post( $url, [
        'method'=>'POST','timeout'=>8,'redirection'=>0,'blocking'=>true,'sslverify'=>true,
        'headers'=>['Content-Type'=>'application/json','Authorization'=>'Bearer ' . $key],
        'body'=>wp_json_encode( $payload ),
    ] );

    if ( is_wp_error( $response ) ) {
        error_log('[Animalia Repartos] Error envio #' . $order_id . ': ' . $response->get_error_message());
        return;
    }
    $code = wp_remote_retrieve_response_code( $response );
    $body = wp_remote_retrieve_body( $response );
    if ( $code >= 200 && $code < 300 ) {
        $order->update_meta_data('_animalia_repartos_notificado', '1');
        $order->update_meta_data('_animalia_repartos_response', substr($body, 0, 1000));
        $order->save();
    } else {
        error_log('[Animalia Repartos] #' . $order_id . ' HTTP ' . $code . ': ' . $body);
    }
}
