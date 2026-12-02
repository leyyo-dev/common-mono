# Limits

- A DTO that crosses into an isolated worker or back (an argument, a result, a notice, a relayed payload) is rebuilt as input, so its server-set fields (`@ServerSet`, `ServerSet<T>`: an id, a `createdAt`) are dropped, also in the DTOs inside it; pass such a record as plain data (todo [common-1637]).
