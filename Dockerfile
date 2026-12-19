FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY cmd ./cmd
COPY internal ./internal
COPY db/migrations ./db/migrations
RUN CGO_ENABLED=0 go build -trimpath -o /kuda ./cmd/server

FROM scratch
WORKDIR /app
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=build /kuda /app/kuda
USER 65532:65532
EXPOSE 3000
ENTRYPOINT ["/app/kuda"]
