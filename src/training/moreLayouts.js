// More keyboard layouts: rows of characters, unshifted then shifted, one per physical key.
// Taken from xkeyboard-config (the X.Org keyboard database, MIT/X11-style licences). Accent (dead) keys show their accent.
export const MORE_LAYOUTS = {
  'colemak-dh': {
    label: 'Colemak-DH (US)', family: 'colemak', defaultPhysical: 'ansi',
    rows: {
      num: ['` 1 2 3 4 5 6 7 8 9 0 - =', '~ ! @ # $ % ^ & * ( ) _ +'],
      top: ['q w f p b j l u y ; [ ] \\', 'Q W F P B J L U Y : { } |'],
      home: ['a r s t g m n e i o \'', 'A R S T G M N E I O "'],
      bottom: ['_ x c d v z k h , . /', '_ X C D V Z K H < > ?'],
    },
  },
  'workman': {
    label: 'Workman (US)', family: 'workman', defaultPhysical: 'ansi',
    rows: {
      num: ['` 1 2 3 4 5 6 7 8 9 0 - =', '~ ! @ # $ % ^ & * ( ) _ +'],
      top: ['q d r w b j f u p ; [ ] \\', 'Q D R W B J F U P : { } |'],
      home: ['a s h t g y n e o i \'', 'A S H T G Y N E O I "'],
      bottom: ['_ z x m c v k l , . /', '_ Z X M C V K L < > ?'],
    },
  },
  'spanish': {
    label: 'Spanish (Spain)', family: 'qwerty', defaultPhysical: 'iso',
    rows: {
      num: ['º 1 2 3 4 5 6 7 8 9 0 \' ¡', 'ª ! " · $ % & / ( ) = ? ¿'],
      top: ['q w e r t y u i o p ` + ç', 'Q W E R T Y U I O P ^ * Ç'],
      home: ['a s d f g h j k l ñ ´', 'A S D F G H J K L Ñ ¨'],
      bottom: ['< z x c v b n m , . -', '> Z X C V B N M ; : _'],
    },
  },
  'spanish-latam': {
    label: 'Spanish (Latin America)', family: 'qwerty', defaultPhysical: 'iso',
    rows: {
      num: ['| 1 2 3 4 5 6 7 8 9 0 \' ¿', '° ! " # $ % & / ( ) = ? ¡'],
      top: ['q w e r t y u i o p ´ + }', 'Q W E R T Y U I O P ¨ * ]'],
      home: ['a s d f g h j k l ñ {', 'A S D F G H J K L Ñ ['],
      bottom: ['< z x c v b n m , . -', '> Z X C V B N M ; : _'],
    },
  },
  'portuguese-br': {
    label: 'Portuguese (Brazil)', family: 'qwerty', defaultPhysical: 'iso',
    rows: {
      num: ['\' 1 2 3 4 5 6 7 8 9 0 - =', '" ! @ # $ % ¨ & * ( ) _ +'],
      top: ['q w e r t y u i o p ´ [ ]', 'Q W E R T Y U I O P ` { }'],
      home: ['a s d f g h j k l ç ~', 'A S D F G H J K L Ç ^'],
      bottom: ['\\ z x c v b n m , . ;', '| Z X C V B N M < > :'],
    },
  },
  'portuguese-pt': {
    label: 'Portuguese (Portugal)', family: 'qwerty', defaultPhysical: 'iso',
    rows: {
      num: ['\\ 1 2 3 4 5 6 7 8 9 0 \' «', '| ! " # $ % & / ( ) = ? »'],
      top: ['q w e r t y u i o p + ´ ~', 'Q W E R T Y U I O P * ` ^'],
      home: ['a s d f g h j k l ç º', 'A S D F G H J K L Ç ª'],
      bottom: ['< z x c v b n m , . -', '> Z X C V B N M ; : _'],
    },
  },
  'italian': {
    label: 'Italian', family: 'qwerty', defaultPhysical: 'iso',
    rows: {
      num: ['\\ 1 2 3 4 5 6 7 8 9 0 \' ì', '| ! " £ $ % & / ( ) = ? ^'],
      top: ['q w e r t y u i o p è + ù', 'Q W E R T Y U I O P é * §'],
      home: ['a s d f g h j k l ò à', 'A S D F G H J K L ç °'],
      bottom: ['< z x c v b n m , . -', '> Z X C V B N M ; : _'],
    },
  },
  'swedish': {
    label: 'Swedish / Finnish', family: 'qwerty', defaultPhysical: 'iso',
    rows: {
      num: ['§ 1 2 3 4 5 6 7 8 9 0 + ´', '½ ! " # ¤ % & / ( ) = ? `'],
      top: ['q w e r t y u i o p å ¨ \'', 'Q W E R T Y U I O P Å ^ *'],
      home: ['a s d f g h j k l ö ä', 'A S D F G H J K L Ö Ä'],
      bottom: ['< z x c v b n m , . -', '> Z X C V B N M ; : _'],
    },
  },
  'norwegian': {
    label: 'Norwegian', family: 'qwerty', defaultPhysical: 'iso',
    rows: {
      num: ['| 1 2 3 4 5 6 7 8 9 0 + \\', '§ ! " # ¤ % & / ( ) = ? `'],
      top: ['q w e r t y u i o p å ¨ \'', 'Q W E R T Y U I O P Å ^ *'],
      home: ['a s d f g h j k l ø æ', 'A S D F G H J K L Ø Æ'],
      bottom: ['< z x c v b n m , . -', '> Z X C V B N M ; : _'],
    },
  },
  'danish': {
    label: 'Danish', family: 'qwerty', defaultPhysical: 'iso',
    rows: {
      num: ['½ 1 2 3 4 5 6 7 8 9 0 + ´', '§ ! " # ¤ % & / ( ) = ? `'],
      top: ['q w e r t y u i o p å ¨ \'', 'Q W E R T Y U I O P Å ^ *'],
      home: ['a s d f g h j k l æ ø', 'A S D F G H J K L Æ Ø'],
      bottom: ['< z x c v b n m , . -', '> Z X C V B N M ; : _'],
    },
  },
  'swiss-german': {
    label: 'Swiss German', family: 'qwertz', defaultPhysical: 'iso',
    rows: {
      num: ['§ 1 2 3 4 5 6 7 8 9 0 \' ^', '° + " * ç % & / ( ) = ? `'],
      top: ['q w e r t z u i o p ü ¨ $', 'Q W E R T Z U I O P è ! £'],
      home: ['a s d f g h j k l ö ä', 'A S D F G H J K L é à'],
      bottom: ['< y x c v b n m , . -', '> Y X C V B N M ; : _'],
    },
  },
  'belgian': {
    label: 'Belgian', family: 'azerty', defaultPhysical: 'iso',
    rows: {
      num: ['² & é " \' ( § è ! ç à ) -', '³ 1 2 3 4 5 6 7 8 9 0 ° _'],
      top: ['a z e r t y u i o p ^ $ µ', 'A Z E R T Y U I O P ¨ * £'],
      home: ['q s d f g h j k l m ù', 'Q S D F G H J K L M %'],
      bottom: ['< w x c v b n , ; : =', '> W X C V B N ? . / +'],
    },
  },
  'canadian-french': {
    label: 'French (Canada)', family: 'qwerty', defaultPhysical: 'iso',
    rows: {
      num: ['# 1 2 3 4 5 6 7 8 9 0 - =', '| ! " / $ % ? & * ( ) _ +'],
      top: ['q w e r t y u i o p ^ ¸ <', 'Q W E R T Y U I O P ^ ¨ >'],
      home: ['a s d f g h j k l ; `', 'A S D F G H J K L : `'],
      bottom: ['« z x c v b n m , . é', '» Z X C V B N M \' . É'],
    },
  },
}
