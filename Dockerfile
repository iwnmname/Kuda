FROM golang:1.25-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY *.go ./
RUN CGO_ENABLED=0 go build -trimpath -o /kuda .

FROM scratch
WORKDIR /app
COPY --from=build /kuda /app/kuda
USER 65532:65532
EXPOSE 3000
ENTRYPOINT ["/app/kuda"]
