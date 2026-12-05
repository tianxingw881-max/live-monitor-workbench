#!/bin/zsh
root="${0:A:h}"
if [[ -d "$root/dist/直播录制台.app" ]]; then
  /usr/bin/open "$root/dist/直播录制台.app"
else
  /usr/bin/open "$root/../直播录制台.app"
fi
