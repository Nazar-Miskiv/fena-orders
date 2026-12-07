import { useEffect, useRef, useState } from 'react'
import {
  newIdempotencyKey,
  orderApi,
  RequestError,
} from '../features/orders/api/orderApi'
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
  const paymentRequest = useRef<{
    action: 'success' | 'failure'
    key: string
  } | null>(null)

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

  const expiresAt = order?.status === 'open' ? order.expiresAt : undefined
  useEffect(() => {
    if (!expiresAt) return
    const deadline = Date.parse(expiresAt)
    let active = true
    let polling = false
    let lastCheck = performance.now() - 2000
    function tick() {
      const now = Date.now()
      const seconds = Math.max(0, Math.ceil((deadline - now) / 1000))
      setSecondsRemaining(seconds)
      const elapsed = performance.now()
      const interval = seconds ? 4000 : 2000
      if (submitting.current || polling || elapsed - lastCheck < interval)
        return
      lastCheck = elapsed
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

  const awaitingConfirmation = Boolean(order?.paidAt && !order?.confirmation)
  useEffect(() => {
    if (!awaitingConfirmation) return
    let active = true
    let polling = false
    const timer = window.setInterval(async () => {
      if (polling || submitting.current) return
      polling = true
      const requestVersion = requestRevision.current
      try {
        const value = await orderApi.details(id)
        if (
          active &&
          !submitting.current &&
          requestVersion === requestRevision.current
        )
          setOrder(value)
      } catch {
        // A later poll can recover from a transient network error.
      } finally {
        polling = false
      }
    }, 2000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [awaitingConfirmation, id])

  async function submitAction(action: OrderAction) {
    if (submitting.current) return
    submitting.current = true
    requestRevision.current++
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (action === 'refund') {
        const refund = await orderApi.refund(id)
        setOrder((current) => ({ ...current, ...refund }))
        setNotice('Full refund completed.')
      } else {
        const previousRequest = paymentRequest.current
        const request =
          previousRequest?.action === action
            ? previousRequest
            : { action, key: newIdempotencyKey() }
        paymentRequest.current = request
        const result = await orderApi.pay(id, action, request.key)
        paymentRequest.current = null
        setOrder(result.order)
        if (request === previousRequest) setRefreshCount((count) => count + 1)
        setNotice(
          action === 'success'
            ? 'Payment completed.'
            : 'Payment attempt declined.',
        )
      }
    } catch (reason) {
      if (
        action !== 'refund' &&
        reason instanceof RequestError &&
        reason.status < 500
      )
        paymentRequest.current = null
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
