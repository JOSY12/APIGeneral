-- Read-only aggregate checks. No rows or credentials are exported.
SELECT 'favoritos_duplicados' AS check_name,count(*)::int AS conflicts
FROM (SELECT usuario_id,producto_id FROM sena.favoritos GROUP BY 1,2 HAVING count(*)>1) groups
UNION ALL
SELECT 'direcciones_predeterminadas_duplicadas',count(*)::int
FROM (SELECT usuario_id FROM sena.direcciones_usuarios WHERE predeterminada IS TRUE GROUP BY 1 HAVING count(*)>1) groups
UNION ALL
SELECT 'stock_invalido',count(*)::int FROM sena.productos WHERE stock IS NULL OR stock<0
UNION ALL
SELECT 'cantidades_compra_invalidas',count(*)::int FROM sena.compras_productos WHERE cantidad<=0;
