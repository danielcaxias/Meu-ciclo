# Meu Ciclo — gerenciador de estudos

Aplicativo web instalável (PWA), em português, para ciclo contínuo de estudos.

## Como executar

O aplicativo usa IndexedDB e Service Worker, portanto deve ser aberto por `localhost` ou HTTPS (não diretamente por `file://`).

### Opção 1 — executar no computador

1. Instale Node.js (versão LTS).
2. Abra um terminal nesta pasta.
3. Execute:

```bash
npx serve .
```

4. Abra o endereço local informado pelo comando.

### Opção 2 — publicar gratuitamente para instalar no Android

Publique o conteúdo desta pasta em um serviço de hospedagem estática com HTTPS, por exemplo GitHub Pages, Netlify ou Cloudflare Pages. O Firebase é usado para autenticação e sincronização na nuvem.

Depois, no Android:
1. Abra o endereço publicado no Chrome.
2. Toque no menu ⋮.
3. Escolha **Instalar app** ou **Adicionar à tela inicial**.

## Recursos

- Ciclo sequencial persistente, sem reinício diário.
- Blocos repetidos, duração configurável, reordenação e exclusão.
- Cronômetro com pausa/retomada e registro final.
- Registro manual, assunto, questões, acertos e observações.
- Histórico com filtros e edição/exclusão.
- Estatísticas por período, matéria e últimos 14 dias.
- Backup completo JSON e exportação CSV.
- IndexedDB local e funcionamento offline após primeira carga.
- Login Google e sincronização entre dispositivos pelo Firebase/Firestore.
- Metas diárias e semanais de tempo e questões, com acompanhamento no painel.
- Precisão de acertos por matéria nas estatísticas.
- Sincronização manual e tentativa de sincronização ao restabelecer a conexão.

## Dados e privacidade

Os registros ficam no IndexedDB do navegador/dispositivo e são sincronizados com o Firebase/Firestore quando há uma conta autenticada e conexão. A sincronização também pode ser solicitada manualmente nas configurações e é tentada novamente quando a conexão retorna. Exporte backups JSON periodicamente: a nuvem não substitui uma cópia independente. Limpar os dados do navegador pode apagar a cópia local.

## Observações

- A primeira instalação precisa carregar os arquivos pelo menos uma vez com internet.
- A hospedagem HTTPS é necessária para instalação PWA e Service Worker.
- O app foi desenvolvido sem dependências de bibliotecas externas para o funcionamento principal.
