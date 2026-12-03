# Cloud Functions — Meu Ciclo

## O que está implementado

- `saveUserState`: gravação autenticada do estado no servidor, mesclagem transacional e validação de todos os elementos.
- Orçamento conservador de aproximadamente 850 KiB para o documento, abaixo do teto rígido de 1 MiB do Firestore.
- Limites de bytes UTF-8 por campo, tipos, números, IDs, datas, cores e coerência entre questões/acertos.
- Limite de 100 contas com reserva transacional antes da criação, confirmação assíncrona e liberação após exclusão efetiva.
- Reservas sem confirmação expiram após 5 minutos e são recolhidas no próximo cadastro.
- Tombstone de exclusão impede que um evento de criação atrasado ressuscite uma vaga já liberada.
- App Check é obrigatório na função de gravação; o SDK web anexa o token automaticamente quando o App Check está inicializado.

## Requisitos antes de publicar

1. Plano Blaze e faturamento configurado no projeto Firebase/Google Cloud para Cloud Functions.
2. Firebase Authentication atualizado para **Firebase Authentication with Identity Platform**. O gatilho `beforeCreate` depende desse upgrade.
3. Inicializar a contagem real de usuários antes de habilitar o gatilho de bloqueio. Ver instruções abaixo.
4. Implantar as funções e, somente depois, registrar `beforeUserCreated` como gatilho **Before create** no Identity Platform.
5. Manter o gatilho de exclusão `releaseDeletedAccount` implantado. Exclusões em lote pelo Admin SDK não disparam o evento; excluir usuários individualmente.

## Inicialização da capacidade — obrigatória

Não publique/registre o bloqueio antes de executar a migração. O script consulta Firebase Authentication via Admin SDK e cria o registro de cada UID existente, preservando as contas atuais.

- Faça isso em janela controlada, sem cadastros/exclusões simultâneos.
- Obtenha uma credencial de serviço com privilégios mínimos necessários e guarde-a fora do repositório.
- Na pasta `functions`, execute `npm install`.
- Configure `GOOGLE_APPLICATION_CREDENTIALS` para o arquivo seguro e execute `node initialize-capacity.js`.
- Confira no log a contagem comparando com Authentication > Users.
- Não execute novamente depois de inicializado; o script se recusa a sobrescrever a contagem.

Nunca envie a chave JSON ao GitHub, ao ChatGPT ou ao frontend.

## Publicação — ordem segura

Não aplique tudo de uma vez: o cliente antigo grava diretamente no Firestore, enquanto esta versão nova grava pela callable.

1. Na raiz do repositório, autentique o Firebase CLI e confirme que o projeto selecionado é `meu-ciclo-efe3b`.
2. Em `functions/`, execute `npm install`; depois, na raiz, execute `firebase deploy --only functions`. Isso disponibiliza a callable antes de o site passar a chamá-la.
3. Atualize/publica o cliente da branch de segurança no GitHub Pages. O cache do service worker foi versionado para forçar a atualização do JavaScript.
4. Depois que o cliente novo estiver publicado, execute `firebase deploy --only firestore:rules`. As regras passam a negar escritas diretas do navegador; somente o Admin SDK da callable pode gravar.
5. Só então, se o limite de contas for desejado imediatamente, registre `beforeUserCreated` como gatilho **Before create** em Identity Platform > Settings > Triggers. Não associe a **Before sign in**.

O deploy das funções não registra automaticamente o blocking trigger. Não o habilite antes de executar a inicialização da contagem. Se App Check ainda não estiver entregando tokens válidos ao cliente web, a callable recusará sincronizações; teste primeiro com uma conta e um dispositivo.

## Testes

`cd functions && npm install && npm test`

Os testes atuais cobrem validação de esquema, bytes UTF-8, coerência de questões, mesclagem de exclusões e preservação de registros mais recentes. Antes de produção, também execute testes integrados com Firebase Emulator e teste de concorrência do limite de vagas.

## Limites e comportamento

O teto de 850 KiB é uma margem conservadora calculada pelo servidor, não uma medição exata do encoding interno do Firestore. Se o estado exceder o orçamento, a sincronização será recusada sem truncar ou apagar histórico local. O modelo atual ainda mantém o histórico em um documento; a evolução para subcoleções será necessária se o volume crescer muito.
