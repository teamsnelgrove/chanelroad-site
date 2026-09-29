default:
    @just --list

build:
    rm -rf public
    zine release

deploy: build
    rsync -avz --delete public/ peter@zoro:/srv/html/chanelroad/
