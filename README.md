# TBDezign Calculadoras

Calculadoras internas de orçamento da TBDezign.

- `index.html` — página inicial com links para as duas calculadoras
- `apparel.html` — Apparel Quotes (Silk Screen, DTF, Bordado)
- `proof.html` — Final Proof: prova final de camisas a partir do pedido da Shopify (função `apparel-checkout`, mode `proof`), fotos da Photo library da Apparel Quotes, logo no tamanho real (escala pela tabela de medidas + contorno da camisa), texto PT/EN/ES
- `pricing.html` — Pricing Calculator (cartões, impressos, etiquetas, banners, brindes)
- `reviews.html` — Reviews: emails de review (agendados/enviados/respondidos), link individual de cada pedido, prévia do email e link para pedidos antigos (função `reviews-admin`)

Os produtos ficam no banco Supabase (projeto `tbdezign-calculadoras`), protegido por login.
Nenhum custo ou dado de produto fica neste repositório.
