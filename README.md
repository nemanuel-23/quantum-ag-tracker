# Quantum Ag — Inventory & Delivery Tracker

Orders, deliveries, returns, stock and pump/tote tracking for BWF product customers.
Runs in any browser and installs to a phone's home screen. It works offline and syncs
between everyone signed in.

**Live:** https://orders.quantumag.farm · **Preview:** https://orders.quantumag.farm/preview/

## What it does

- **Dashboard:** what to deliver, what isn't invoiced, products short, pumps on farms,
  sales. A *Needs attention* panel lists over-deliveries (add to order, weigh back, or
  settle) and stock that went negative.
- **Orders:** type-ahead product entry, list/matrix views, frozen customer column, filters,
  bulk *Mark invoiced* / status / *Deliver together*, and order value at list price.
- **Deliveries:** one flow for one order, several orders for a customer, or a group. Over-
  delivery can be flagged or added to the order. Also extra products, notes, **drawn
  signatures**, delivered-by, photos (synced), pumps/totes, and a printable or shareable
  ticket. Deliveries can be edited or deleted (with undo).
- **Returns:** weigh-backs and other returns credit stock. Linking one to an order clears
  its over-delivery flag. Printable return ticket.
- **Inventory:** a physical ledger. *On hand* (received + returned − delivered), *Owed*
  (open orders, any year) and *Available* (on hand − owed). Tap any product to see every
  order and every stock movement with a running balance. Receive stock or record a count
  correction by typing product names.
- **Purchase orders:** enter what you order from BW, so it shows as *On order*. Receive all or
  part as it arrives and it moves into *On hand* / *Available*.
- **Customers:** phone/email/notes (tap to call or text), open orders, pumps and totes out,
  amount not invoiced. Groups with totals sit at the bottom.

## Tech

React 18 compiled by esbuild into one HTML file · Neon Postgres + Neon Auth (email codes)
+ Neon Data API with row-level security · record-level offline-first sync with history.
See `docs/DEPLOYMENT.md` for build, deploy and database details, and `docs/WORKLOG.md` for
the change log.
