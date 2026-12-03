# Meu Ciclo — gerenciador de estudos

Aplicativo web instalável (PWA), em português, para ciclo contínuo de estudos.

## Execução e publicação gratuita

O app usa IndexedDB e Service Worker e pode ser publicado gratuitamente no GitHub Pages. Firebase Authentication e Cloud Firestore continuam sendo usados para login e sincronização no plano Spark, respeitando as cotas gratuitas e limites atuais do Firebase.

## Recursos

- Ciclo sequencial persistente, blocos configuráveis e reordenação.
- Cronômetro, registros manuais, histórico e estatísticas.
- Backup completo JSON e exportação CSV.
- IndexedDB local e funcionamento offline após a primeira carga.
- Login Google e e-mail/senha com sincronização Firestore.
- Metas diárias e semanais.

## Segurança e limites

- Firestore Rules exigem autenticação e UID correspondente ao documento.
- O documento aceita somente os campos esperados e impõe limites máximos de quantidade para listas.
- O cliente valida os registros antes da sincronização e recusa snapshots acima de aproximadamente 850 KiB, preservando os dados locais e sem truncar histórico.
- O limite de 850 KiB é uma margem conservadora baseada no tamanho UTF-8 serializado; não é medição exata do tamanho interno do documento Firestore.
- As regras não percorrem arbitrariamente todos os objetos das listas. A validação detalhada no cliente evita erros acidentais, mas não deve ser confundida com validação de servidor contra um cliente deliberadamente modificado.
- App Check pode continuar ativo conforme a configuração gratuita disponível no projeto; não é substituto para autenticação nem para regras.

## Limite de contas

O plano Spark não oferece, neste desenho, um mecanismo confiável para bloquear atomicamente a criação da 101ª conta. Uma checagem em JavaScript pode ser contornada e não seria segurança real. A contagem deve ser acompanhada manualmente em Firebase Authentication > Users. Ao chegar a 100 contas, é necessário suspender a divulgação e revisar manualmente o cadastro; isso não garante bloqueio técnico de novas contas. A exclusão de conta libera espaço na contagem administrativa, mas não há contador automático confiável no cliente.

## Backup e privacidade

Os registros ficam no IndexedDB e, com login e conexão, no Firestore. Exporte backups JSON periodicamente e mantenha cópias fora do dispositivo. Não limpe os dados do navegador antes de confirmar a sincronização.

## Observações

- Abra por HTTPS ou localhost, não por `file://`.
- A publicação do site pode ser feita pelo GitHub Pages.
- Nenhuma Cloud Function, plano Blaze ou Identity Platform é necessário para esta configuração.
