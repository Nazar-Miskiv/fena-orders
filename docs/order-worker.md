# Order worker operations

## Worker rollout

Apply migrations before starting the worker. Existing pending orders are picked up via their stored deadlines. Checkout no longer creates delayed expiry jobs. Retire legacy expiry consumers after rolling out the new worker; existing jobs can age out under the previous queue configuration. A worker outage can delay the displayed expiry status. Payment still rejects expired orders using the database clock.

## Confirmation retry and recovery

Confirmation runs asynchronously. The simulated sender records a successful delivery in `confirmation_deliveries` once per order. Use this query to inspect successful deliveries.

```sh
docker compose exec -T postgres psql -U fena -d fena_orders_local -c 'select recipient, body, "sentAt" from confirmation_deliveries order by "sentAt" desc;'
```

After the initial attempt and three retries fail, pg-boss stores the payload and failure metadata in `send-confirmation-dead-letter` for up to 30 days. Payment remains successful. The following query lists jobs awaiting recovery.

```sh
docker compose exec -T postgres psql -U fena -d fena_orders_local -c "select id, data, source_retry_count, source_output, keep_until from pgboss.job where name = 'send-confirmation-dead-letter' order by created_on;"
```

After fixing the cause, redrive a selected job by its dead-letter ID. pg-boss moves the job back to the confirmation queue. Keep the worker running and verify that a delivery record appears for the order.

```sh
DLQ_JOB_ID='<dead-letter job id>'
node --import tsx --input-type=module - "$DLQ_JOB_ID" <<'JS'
import { orderQueues } from './api/src/queue/orderJobs.ts'
import { connectQueue } from './api/src/queue/runtime.ts'

const boss = connectQueue()
await boss.start()
try {
  const count = await boss.redrive(orderQueues.failedConfirmation, {
    ids: [process.argv[2]],
  })
  console.log(`Confirmation jobs redriven: ${count}`)
} finally {
  await boss.stop()
}
JS
```
