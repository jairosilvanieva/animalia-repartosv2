if ( ! defined('ABSPATH') ) exit;

add_action('woocommerce_order_status_changed', 'animalia_retiros_on_status_change', 25, 4);
function animalia_retiros_on_status_change( $order_id, $from, $to, $order ) {
    if ( ! $order ) return;
    if ( $order->get_meta('_animalia_retiros_notificado') ) return;
    if ( in_array($to, ['processing', 'completed'], true) ) {
        animalia_retiros_enviar( $order_id );
    }
}

add_action('woocommerce_checkout_order_processed', 'animalia_retiros_on_pending_manual', 25, 1);
function animalia_retiros_on_pending_manual( $order_id ) {
    $order = wc_get_order( $order_id );
    if ( ! $order ) return;
    if ( $order->get_meta('_animalia_retiros_notificado') ) return;
    if ( $order->get_status() !== 'pending' ) return;

    $metodo = strtolower( $order->get_payment_method_title() ?: '' );
    foreach ( ['dinero disponible en mercado pago o transferencia bancaria','modo + bbva','galicia + modo'] as $needle ) {
        if ( strpos($metodo, $needle) !== false ) { animalia_retiros_enviar( $order_id ); return; }
    }
}

function animalia_retiros_enviar( $order_id ) {
    // URL y KEY inline (sin define, para que no choque con el snippet de repartos)
    $url = 'https://reparto.animalia.com.ar/api/orders/from-woocommerce';
    $key = 'CLAVE_AQUI'; // <-- pegar la clave nueva entre las comillas

    $order = wc_get_order( $order_id );
    if ( ! $order ) return;
    if ( $order->get_meta('_animalia_retiros_notificado') ) return;

    // Solo seguimos si es RETIRO (lo contrario al snippet de repartos).
    $envio = method_exists($order, 'get_shipping_method') ? $order->get_shipping_method() : '';
    $envio_low = strtolower( $envio );
    $es_retiro = ( strpos($envio_low, 'retiro') !== false || strpos($envio_low, 'sucursal') !== false );
    if ( ! $es_retiro ) return;

    $nombre_cliente = trim( $order->get_billing_first_name() . ' ' . $order->get_billing_last_name() );
    $telefono = $order->get_billing_phone() ?: '';
    $dni = $order->get_meta('_billing_dni') ?: '';

    // Direccion de referencia (formulario nuevo: calle + numero en campos custom).
    $calle  = trim( (string) ( $order->get_meta('_billing_street_name')   ?: $order->get_meta('billing_street_name') ) );
    $numero = trim( (string) ( $order->get_meta('_billing_street_number') ?: $order->get_meta('billing_street_number') ) );
    if ( $calle === '' ) $calle = trim( (string) $order->get_billing_address_1() );
    $direccion_ref = trim( $calle . ' ' . $numero );

    $ciudad = $order->get_billing_city() ?: 'Mar del Plata';
    $cp = preg_replace('/^B?/i', '', trim( (string) $order->get_billing_postcode() ));
    $nota = $order->get_customer_note() ?: '';

    $metodo_pago = $order->get_payment_method_title() ?: '';

    // Botón de Mercado Pago: el pedido puede venir sin título de pago (igual que en repartos).
    $metodo_pago_id = $order->get_payment_method();
    if ( ! $metodo_pago ) {
        $gateways = WC()->payment_gateways()->payment_gateways();
        if ( $metodo_pago_id && isset( $gateways[ $metodo_pago_id ] ) ) {
            $metodo_pago = wp_strip_all_tags( $gateways[ $metodo_pago_id ]->get_title() );
        } else {
            $metodo_pago = $metodo_pago_id ?: '';
        }
    }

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

    $payload = [
        'origen'             => 'woocommerce',
        'tipo'               => 'retiro',
        'order_id'           => (int) $order->get_id(),
        'order_number'       => (string) $order->get_order_number(),
        'fecha'              => $order->get_date_created() ? $order->get_date_created()->date('Y-m-d H:i:s') : current_time('mysql'),
        'fecha_reparto'      => date('Y-m-d'),
        'nombre_cliente'     => $nombre_cliente,
        'telefono'           => $telefono,
        'dni'                => $dni,
        'direccion_envio'    => $direccion_ref ?: 'Retiro en local',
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

    if ( is_wp_error( $response ) ) { error_log('[Animalia Retiros] Error envio #' . $order_id . ': ' . $response->get_error_message()); return; }

    $code = wp_remote_retrieve_response_code( $response );
    $body = wp_remote_retrieve_body( $response );
    if ( $code >= 200 && $code < 300 ) {
        $order->update_meta_data('_animalia_retiros_notificado', '1');
        $order->update_meta_data('_animalia_retiros_response', substr($body, 0, 1000));
        $order->save();
    } else {
        error_log('[Animalia Retiros] #' . $order_id . ' HTTP ' . $code . ': ' . $body);
    }
}
