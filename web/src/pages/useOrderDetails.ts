import { useEffect, useRef, useState } from 'react'
import { orderApi } from '../features/orders/api/orderApi'
import type { Order, OrderAction } from '../features/orders/model/orderTypes'

export function useOrderDetails(id: string) {
  const [order, setOrder] = useState<Order>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [refreshCount, setRefreshCount] = useState(0)
  const [secondsRemaining, setSecondsRemaining] = useState<number>()
  const submitting = useRef(false)
  const requestRevision = useRef(0)

  useEffect(() => {
    const requestVersion = ++requestRevision.current
    orderApi.details(id).then(
      (value) => {
        if (requestRevision.current === requestVersion) setOrder(value)
      },
      (reason: Error) => {
        if (requestRevision.current === requestVersion) setError(reason.message)
      },
    )
    return () => {
      requestRevision.current++
    }
  }, [id, refreshCount])

  const expiresAt =
    order?.paymentStatus === 'pending' ? order.expiresAt : undefined
  useEffect(() => {
    if (!expiresAt) return
    const deadline = Date.parse(expiresAt)
    let active = true
    let polling = false
    let lastCheck = 0
    function tick() {
      const now = Date.now()
      const seconds = Math.max(0, Math.ceil((deadline - now) / 1000))
      setSecondsRemaining(seconds)
      if (seconds || submitting.current || polling || now - lastCheck < 2000)
        return
      lastCheck = now
      polling = true
      const requestVersion = requestRevision.current
      void orderApi
        .details(id)
        .then(
          (value) => {
            if (
              active &&
              !submitting.current &&
              requestRevision.current === requestVersion
            )
              setOrder(value)
          },
          () => {
            // Keep polling after a transient network failure.
          },
        )
        .finally(() => {
          polling = false
        })
    }
    tick()
    const timer = window.setInterval(tick, 1000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [expiresAt, id])

  async function submitAction(action: OrderAction) {
    if (submitting.current) return
    submitting.current = true
    requestRevision.current++
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (action === 'refund') {
        setOrder(await orderApi.refund(id))
        setNotice('Full refund completed.')
      } else {
        const result = await orderApi.pay(id, action)
        setOrder(result.order)
        setNotice(
          action === 'success'
            ? 'Payment completed.'
            : 'Payment declined. You can try again before the deadline.',
        )
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The request failed.')
      try {
        setOrder(await orderApi.details(id))
      } catch {
        /* Preserve the original action error. */
      }
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  function retry() {
    setError('')
    setRefreshCount((count) => count + 1)
  }

  return { order, error, notice, busy, secondsRemaining, retry, submitAction }
}
