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

Publique o conteúdo desta pasta em um serviço de hospedagem estática com HTTPS, por exemplo GitHub Pages, Netlify ou Cloudflare Pages. Não é necessário backend.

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

## Dados e privacidade

Os registros ficam no IndexedDB do navegador/dispositivo. Não existe conta nem sincronização automática entre aparelhos. Exporte backups periodicamente. Limpar os dados do navegador pode apagar os registros.

## Observações

- A primeira instalação precisa carregar os arquivos pelo menos uma vez com internet.
- A hospedagem HTTPS é necessária para instalação PWA e Service Worker.
- O app foi desenvolvido sem dependências de bibliotecas externas para o funcionamento principal.
