\getenv app_password KUDA_DB_PASSWORD
CREATE ROLE kuda LOGIN PASSWORD :'app_password';
ALTER DATABASE kuda OWNER TO kuda;
